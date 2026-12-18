/*
 * OEE_EXTERNAL_JC_SESSION_CACHE_PASS9
 * Short-lived cache across full-page machine switches.
 * GET /api/oee-machine/external-jc/list only.
 * TTL: 15 seconds.
 */
(function () {
    "use strict";

    if (window.__oeeExternalJcCachePass9) {
        return;
    }

    window.__oeeExternalJcCachePass9 = true;

    var KEY = "nmtg_oee_external_jc_cache_pass9";
    var TARGET = "/api/oee-machine/external-jc/list";
    var TTL = 15000;
    var originalFetch = window.fetch.bind(window);

    window.fetch = function (input, init) {
        var raw = typeof input === "string"
            ? input
            : (input && input.url) || "";

        var method = String(
            (init && init.method) ||
            (input && input.method) ||
            "GET"
        ).toUpperCase();

        var url;

        try {
            url = new URL(raw, window.location.href);
        } catch (_) {
            return originalFetch(input, init);
        }

        if (
            method !== "GET" ||
            url.origin !== window.location.origin ||
            url.pathname !== TARGET ||
            url.search ||
            (init && init.cache === "no-store")
        ) {
            return originalFetch(input, init);
        }

        try {
            var saved = JSON.parse(
                sessionStorage.getItem(KEY) || "null"
            );

            if (
                saved &&
                typeof saved.at === "number" &&
                typeof saved.body === "string" &&
                Date.now() >= saved.at &&
                Date.now() - saved.at < TTL
            ) {
                return Promise.resolve(
                    new Response(saved.body, {
                        status: 200,
                        headers: {
                            "Content-Type": "application/json"
                        }
                    })
                );
            }
        } catch (_) {}

        return originalFetch(input, init).then(function (response) {
            if (
                response.ok &&
                String(
                    response.headers.get("content-type") || ""
                ).toLowerCase().includes("json")
            ) {
                response.clone().text().then(function (body) {
                    try {
                        JSON.parse(body);

                        sessionStorage.setItem(
                            KEY,
                            JSON.stringify({
                                at: Date.now(),
                                body: body
                            })
                        );
                    } catch (_) {}
                }).catch(function () {});
            }

            return response;
        });
    };
})();

/*
 * OEE_LOSS_MASTER_SESSION_CACHE_V1
 *
 * Reuse stable loss-master data across full-page machine switches.
 * Cache duration: 30 seconds.
 * Only successful GET responses are stored.
 * Machine-specific APIs are never intercepted.
 */
(function () {
    "use strict";

    if (window.__oeeLossMasterSessionCacheV1) {
        return;
    }

    window.__oeeLossMasterSessionCacheV1 = true;

    var KEY = "nmtg_oee_loss_master_cache_v1";
    var TTL = 30000;
    var TARGET = "/api/oee-machine/loss-master";
    var originalFetch = window.fetch.bind(window);

    window.fetch = function (input, init) {
        var rawUrl = typeof input === "string"
            ? input
            : (input && input.url) || "";

        var method = String(
            (init && init.method) ||
            (input && input.method) ||
            "GET"
        ).toUpperCase();

        var parsed;

        try {
            parsed = new URL(rawUrl, window.location.href);
        } catch (_) {
            return originalFetch(input, init);
        }

        if (
            method !== "GET" ||
            parsed.origin !== window.location.origin ||
            parsed.pathname !== TARGET ||
            parsed.search ||
            (init && init.cache === "no-store")
        ) {
            return originalFetch(input, init);
        }

        try {
            var saved = JSON.parse(
                window.sessionStorage.getItem(KEY) || "null"
            );

            if (
                saved &&
                typeof saved.at === "number" &&
                typeof saved.body === "string" &&
                Date.now() >= saved.at &&
                Date.now() - saved.at < TTL
            ) {
                return Promise.resolve(
                    new Response(saved.body, {
                        status: 200,
                        headers: {
                            "Content-Type": "application/json"
                        }
                    })
                );
            }
        } catch (_) {
            // Storage is optional.
        }

        return originalFetch(input, init).then(function (response) {
            if (
                response.ok &&
                response.headers.get("content-type") &&
                response.headers.get("content-type")
                    .toLowerCase().indexOf("json") >= 0
            ) {
                response.clone().text().then(function (body) {
                    try {
                        JSON.parse(body);

                        window.sessionStorage.setItem(
                            KEY,
                            JSON.stringify({
                                at: Date.now(),
                                body: body
                            })
                        );
                    } catch (_) {
                        // Never interrupt a normal API response.
                    }
                }).catch(function () {});
            }

            return response;
        });
    };
})();
const jcInput =
    document.getElementById(
        "machine-oee-jc-input"
    );


if (jcInput) {

    window.setTimeout(
        function() {
            jcInput.focus();
            jcInput.select();
        },
        100
    );

}



/* MACHINE_OEE_JC_FETCH_V1_START */

let machineOeePendingRunV1 = null;

let machineOeeCurrentFetchedJcV1 = null;

let machineOeeIncomingCardV1 = null;


/* ---------------------------------------------------------
 * HELPERS
 * --------------------------------------------------------- */

function machineOeeEscapeV1(value) {

    return String(
        value === null
        || value === undefined
            ? ""
            : value
    )
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#039;");
}


function machineOeeProcessCategoryV1(
    processName
) {

    const name = String(
        processName || ""
    )
        .trim()
        .toLowerCase();


    if (
        name === "finish operation" ||
        name.startsWith(
            "cnc machining"
        )
    ) {
        return "CNC";
    }


    if (
        name.startsWith(
            "vmc machining"
        )
    ) {
        return "VMC";
    }


    return "";
}


function machineOeeRequiredQtyV1(
    card
) {

    const jcQty =
        Number(
            card?.job_card_qty
            || 0
        );


    if (
        Number.isFinite(jcQty)
        &&
        jcQty > 0
    ) {
        return jcQty;
    }


    const soQty =
        Number(
            card?.so_qty
            || 0
        );


    return (
        Number.isFinite(soQty)
        &&
        soQty > 0
    )
        ? soQty
        : 0;
}


function machineOeeSetSearchEnabledV1(
    enabled
) {

    const input =
        document.getElementById(
            "machine-oee-jc-input"
        );


    const button =
        document.getElementById(
            "machine-oee-fetch-btn"
        );


    if (input) {
        input.disabled =
            !enabled;
    }


    if (button) {
        button.disabled =
            !enabled;

        button.style.cursor =
            enabled
                ? "pointer"
                : "not-allowed";

        button.style.opacity =
            enabled
                ? "1"
                : ".55";
    }


    if (
        enabled
        &&
        input
    ) {

        window.setTimeout(
            function() {

                /*
                 * OEE_FOCUS_STEAL_FIX_V107
                 *
                 * Job Card autofocus is useful only when
                 * the operator is actually free to scan/type
                 * a Job Card.
                 *
                 * Never steal focus from Tool UID, Tool
                 * Action, Corner, Reason, Usage, Shift,
                 * losses, production fields, or any other
                 * active editable control.
                 */

                const active =
                    document.activeElement;


                const activeIsEditable =
                    Boolean(
                        active
                        &&
                        active !== document.body
                        &&
                        (
                            active.matches?.(
                                "input, select, textarea, button"
                            )
                            ||
                            active.isContentEditable
                        )
                    );


                if (
                    activeIsEditable
                    &&
                    active !== input
                ) {

                    return;
                }


                /*
                 * Tool Room / Development can leave the
                 * Job Card input present in DOM while its
                 * section is hidden.
                 *
                 * A hidden JC input must never receive
                 * automatic focus.
                 */
                const style =
                    window.getComputedStyle(
                        input
                    );


                const visible =
                    (
                        input.offsetParent !== null
                        &&
                        !input.hidden
                        &&
                        style.display !== "none"
                        &&
                        style.visibility !== "hidden"
                    );


                if (!visible) {

                    return;
                }


                input.focus();
                input.select();
            },
            80
        );
    }
}


/* ---------------------------------------------------------
 * CHECK IF THIS MACHINE ALREADY HAS PENDING WORK
 * --------------------------------------------------------- */

/*
 * MACHINE_OEE_SHARED_PENDING_READ_V1
 *
 * Share repeated pending-run reads during page initialization.
 * Cache lifetime is intentionally short.
 */
const machineOeePendingReadCacheV1 =
    new Map();


async function machineOeeGetPendingSharedV1(
    machineId
) {

    const key =
        String(
            machineId
            || ""
        ).trim();


    if (!key) {

        throw new Error(
            "Machine ID is required."
        );
    }


    const now =
        Date.now();


    const cached =
        machineOeePendingReadCacheV1.get(
            key
        );


    if (
        cached
        &&
        (
            now
            -
            Number(
                cached.createdAt
                || 0
            )
        ) < 1500
    ) {

        return await cached.promise;
    }


    const promise =
        (async function() {

            const response =
                await fetch(
                    "/api/oee-machine/pending/"
                    +
                    encodeURIComponent(
                        key
                    ),
                    {
                        cache:
                            "no-store"
                    }
                );


            const data =
                await response.json();


            return {
                ok:
                    response.ok,

                status:
                    response.status,

                data:
                    data
            };

        })();


    machineOeePendingReadCacheV1.set(
        key,
        {
            createdAt:
                now,

            promise:
                promise
        }
    );


    try {

        return await promise;

    } catch (error) {

        machineOeePendingReadCacheV1.delete(
            key
        );

        throw error;
    }
}


window.machineOeeGetPendingSharedV1 =
    machineOeeGetPendingSharedV1;


async function machineOeeCheckPendingV1() {

    const context =
        window.NMTG_MACHINE_OEE_CONTEXT;


    const resultHost =
        document.getElementById(
            "machine-oee-jc-result-v1"
        );


    if (
        !context
        ||
        !context.machine_id
        ||
        !resultHost
    ) {
        return;
    }


    try {

        const pendingResultV1 =
            await machineOeeGetPendingSharedV1(
                context.machine_id
            );


        const response = {
            ok:
                pendingResultV1.ok,

            status:
                pendingResultV1.status
        };


        const data =
            pendingResultV1.data;


        if (
            !response.ok
            ||
            data.success === false
        ) {

            throw new Error(
                data.error
                || "Unable to check machine status."
            );
        }


        machineOeePendingRunV1 =
            data.pending_run
            || null;


        if (
            data.has_pending_run
            &&
            machineOeePendingRunV1
        ) {

            machineOeeSetSearchEnabledV1(
                false
            );


            const run =
                machineOeePendingRunV1;


            resultHost.innerHTML = `

                <div class="pending-machine-v1">

                    <h3>
                        Current / Previous Machine Entry
                    </h3>

                    <p>
                        This machine already has an unfinished
                        Job Card. Continue or complete this work
                        before starting another JC.
                    </p>

                    <div
                        class="jc-state-grid-v1"
                        style="margin-top:11px;"
                    >

                        <div class="jc-info-v1">
                            <span>Job Card</span>
                            <strong>
                                ${machineOeeEscapeV1(
                                    run.job_card_no
                                )}
                            </strong>
                        </div>


                        <div class="jc-info-v1">
                            <span>Process</span>
                            <strong>
                                ${machineOeeEscapeV1(
                                    run.process_name
                                )}
                            </strong>
                        </div>


                        <div class="jc-info-v1">
                            <span>Status</span>
                            <strong>
                                ${machineOeeEscapeV1(
                                    run.run_status
                                )}
                            </strong>
                        </div>


                        <div class="jc-info-v1">
                            <span>Operator</span>
                            <strong>
                                ${machineOeeEscapeV1(
                                    run.operator_name
                                    || "-"
                                )}
                            </strong>
                        </div>


                        <div class="jc-info-v1">
                            <span>Started</span>
                            <strong>
                                ${machineOeeEscapeV1(
                                    run.started_at
                                    || "-"
                                )}
                            </strong>
                        </div>


                        <div class="jc-info-v1">
                            <span>Previous Shift</span>
                            <strong>
                                ${machineOeeEscapeV1(
                                    run.shift_name
                                    || "-"
                                )}
                            </strong>
                        </div>

                    </div>

                    <div class="oee-void-action-v1">
                        <button
                            type="button"
                            class="oee-void-btn-v1"
                            data-run-id="${machineOeeEscapeV1(String(run.run_id || ""))}"
                        >
                            Wrong JC? Cancel this entry<i fa class="fa fa-times-circle" aria-hidden="true"></i>
                        </button>
                    </div>

                </div>
            `;

            /* MACHINE_OEE_VOID_BUTTON_V1 */
            (function () {
                var _b = resultHost.querySelector(".oee-void-btn-v1");
                if (!_b) { return; }
                _b.addEventListener("click", async function () {
                    var _rid = _b.dataset.runId;
                    if (!_rid) { return; }
                    if (!confirm("Void this run? This cannot be undone.")) { return; }
                    _b.disabled = true;
                    try {
                        var _r = await fetch(
                            "/api/oee-machine/run/" + _rid + "/void",
                            {
                                method: "POST",
                                headers: { "Content-Type": "application/json" }
                            }
                        );
                        if (_r.ok) {
                            resultHost.innerHTML =
                                '<div class="upcoming">' +
                                '<strong>Entry Cancelled</strong>' +
                                '<span>Run voided. You may now start a new JC.</span>' +
                                '</div>';
                            if (typeof machineOeePendingRunV1 !== "undefined") {
                                machineOeePendingRunV1 = null;
                            }
                            if (typeof machineOeeActiveRunV1 !== "undefined") {
                                machineOeeActiveRunV1 = null;
                            }
                            var _pe = document.getElementById(
                                "machine-oee-production-entry-v1"
                            );
                            if (_pe) { _pe.remove(); }
                            if (typeof machineOeeSetSearchEnabledV1 === "function") {
                                machineOeeSetSearchEnabledV1(true);
                            }
                        } else {
                            var _j = await _r.json().catch(function () { return {}; });
                            ERP.toast(_j.error || "Could not void. Please try again.", "error");
                            _b.disabled = false;
                        }
                    } catch (_e) {
                        ERP.toast("Network error. Please try again.", "error");
                        _b.disabled = false;
                    }
                });
            })();


            return;
        }


        machineOeeSetSearchEnabledV1(
            true
        );


        resultHost.innerHTML = `

            <div class="upcoming">

                <strong>
                    Machine Ready
                </strong>

                <span>
                    Scan / enter Job Card number.
                </span>

            </div>
        `;


    } catch (error) {

        machineOeeSetSearchEnabledV1(
            false
        );


        ERP.toast(
            error.message
            || "Unable to check machine status.",
            "error"
        );
    }
}


/* ---------------------------------------------------------
 * FETCH JC
 *
 * IMPORTANT:
 * Uses EXISTING proven JMS APIs.
 * --------------------------------------------------------- */

async function machineOeeFetchJcV1() {

    if (machineOeePendingRunV1) {
        return;
    }


    const context =
        window.NMTG_MACHINE_OEE_CONTEXT;


    const input =
        document.getElementById(
            "machine-oee-jc-input"
        );


    const resultHost =
        document.getElementById(
            "machine-oee-jc-result-v1"
        );


    const enteredJc =
        String(
            input?.value
            || ""
        ).trim();


    if (!enteredJc) {

        resultHost.innerHTML = "";
        ERP.toast("Please enter Job Card number.", "warn");

        input?.focus();

        return;
    }


    /* AUTO_OEE_ITEM_MODE_GUARD_V1_START */
    if (
        typeof machineOeeItemEntryStateV1 !== "undefined"
        &&
        machineOeeItemEntryStateV1
        &&
        typeof machineOeeItemLookupV1 === "function"
    ) {

        await machineOeeItemLookupV1(
            enteredJc,
            resultHost,
            input
        );

        return;
    }
    /* AUTO_OEE_ITEM_MODE_GUARD_V1_END */


    resultHost.innerHTML = `

        <div class="upcoming">

            <strong>
                Checking Job Card...
            </strong>

            <span>
                Please wait.
            </span>

        </div>
    `;


    try {

        /*
         * Step 1:
         * Existing quality-check fetch resolves
         * shortened JC numbers correctly.
         */
        const fetchResponse =
            await fetch(
                "/api/quality_check/fetch/"
                +
                encodeURIComponent(
                    enteredJc
                ),
                {
                    cache:"no-store"
                }
            );


        const fetchData =
            await fetchResponse.json();


        /*
         * OEE_UI_CLEANUP_V57
         *
         * Keep the already-fetched full JC response for
         * presentation only.
         */
        window.machineOeeUiFetchedDetailsV57 =
            fetchData;



        if (
            !fetchResponse.ok
            ||
            fetchData.success === false
        ) {

            /* OEE_LEGACY_ITEM_CODE_FALLBACK_REMOVED_V1 */
            throw new Error(
                fetchData.error
                || fetchData.message
                || "Job Card not found."
            );
        }


        const actualJc =
            String(
                fetchData?.job_card?.job_card_no
                || enteredJc
            ).trim();


        /*
         * Step 2:
         * Reuse existing current/incoming operator
         * queue logic.
         */
        const queueResponse =
            await fetch(
                "/api/operator/job_cards"
                + "?include_incoming=1"
                + "&job_card_no="
                + encodeURIComponent(
                    actualJc
                ),
                {
                    cache:"no-store"
                }
            );


        const queueData =
            await queueResponse.json();


        if (
            !queueResponse.ok
            ||
            queueData.success === false
        ) {

            throw new Error(
                queueData.error
                || "Unable to validate Job Card process."
            );
        }


        const queueCards =
            queueData.job_cards
            || [];


        // SPLIT_QTY_STAGE_SELECTOR_V1
        const currentCards =
            queueCards.filter(
                function(card) {

                    return (
                        card?.is_incoming !== true
                        &&
                        String(
                            card?.job_card_no
                            || ""
                        ).trim()
                        === actualJc
                    );
                }
            );


        const currentCard =
            currentCards[0]
            || null;


        const incomingCard =
            queueCards.find(
                function(card) {

                    return (
                        card?.is_incoming === true
                        &&
                        String(
                            card?.job_card_no
                            || ""
                        ).trim()
                        === actualJc
                    );
                }
            );


        /*
         * CURRENT CNC/VMC PROCESS
         */
        if (currentCard) {

            const currentProcess =
                String(
                    currentCard.current_process
                    || currentCard.wip_status
                    || ""
                ).trim();


            const stageSelectorHtml =
                (
                    currentCards.length > 1
                )
                ?
                `
                    <select
                        id="machine-oee-stage-select-v1"
                        class="form-control"
                    >
                        ${
                            currentCards.map(
                                function(card, index) {

                                    const process =
                                        String(
                                            card.current_process
                                            || card.wip_status
                                            || ""
                                        ).trim();

                                    const qty =
                                        card.available_qty
                                        ??
                                        card.stage_qty_available
                                        ??
                                        card.job_card_qty
                                        ??
                                        "-";

                                    return `
                                        <option value="${index}">
                                            ${machineOeeEscapeV1(process)}
                                            ? Qty ${machineOeeEscapeV1(qty)}
                                        </option>
                                    `;
                                }
                            ).join("")
                        }
                    </select>
                `
                :
                `
                    <strong>
                        ${machineOeeEscapeV1(
                            currentProcess
                        )}
                    </strong>
                `;


            /* OEE_ANY_MACHINE_ANY_PROCESS_V1
             * The machine-category check that stood here refused the
             * JC lookup before any request was sent, so a JC parked
             * at a non CNC/VMC stage could not even be fetched.
             *
             * Any machine may now run any process the operator is
             * allotted. The backend still checks process access and
             * available quantity, so a wrong pick is refused there
             * with a specific reason instead of here with a guess.
             */


            machineOeeCurrentFetchedJcV1 =
                currentCard;


            machineOeeIncomingCardV1 =
                null;


            input.value =
                actualJc;


            resultHost.innerHTML = `

                <div class="jc-state-v1 success">

                    <div class="jc-state-head-v1">

                        <strong>
                            Job Card Ready
                        </strong>

                        <span class="jc-status-chip-v1">
                            CURRENT PROCESS
                        </span>

                    </div>


                    <div class="jc-state-grid-v1">

                        <!-- OEE_JC_CARD_TRIM_V1
                             Job Card tile removed: the number is already
                             in the input directly above this card. -->
                        <div class="jc-info-v1">
                            <span>Item</span>
                            <strong>
                                ${machineOeeEscapeV1(
                                    currentCard.item_name
                                    || "-"
                                )}
                            </strong>
                        </div>


                        <div class="jc-info-v1">
                            <span>
                                ${
                                    currentCards.length > 1
                                    ? "Select Process / Qty"
                                    : "Current Process"
                                }
                            </span>

                            ${stageSelectorHtml}
                        </div>


                        <!-- OEE_JC_CARD_TRIM_V1
                             Next Process tile removed: the operator books
                             the current process, the next one is noise. -->
                        <div class="jc-info-v1">
                            <span>Available Qty</span>
                            <strong
                                id="machine-oee-available-qty-v1"
                            >
                                ${machineOeeEscapeV1(
                                    currentCard.available_qty
                                    ??
                                    currentCard.job_card_qty
                                    ??
                                    currentCard.so_qty
                                    ??
                                    "-"
                                )}
                            </strong>
                        </div>

                        <!-- OEE_JC_CARD_TRIM_V1
                             Selected Machine tile removed: the machine is
                             already shown in the switcher at the top. -->

                    </div>


                    <!-- OEE_PROCESS_CHANGE_V1 -->
                    <div
                        id="machine-oee-process-change-v1"
                    ></div>


                    <div class="jc-action-v1">

                        <button
                            type="button"
                            class="jc-ready-btn-v1"
                            disabled
                        >
                            <i
                                class="fa fa-play-circle"
                                aria-hidden="true"
                            ></i>

                            <span>
                                Ready to Start
                            </span>
                        </button>

                    </div>

                </div>
            `;


            // OEE_PROCESS_CHANGE_V1
            if (
                typeof machineOeeLoadProcessChangeV1
                === "function"
            ) {
                machineOeeLoadProcessChangeV1(
                    currentCard.job_card_no || ""
                );
            }


            const stageSelect =
                resultHost.querySelector(
                    "#machine-oee-stage-select-v1"
                );


            if (stageSelect) {

                stageSelect.addEventListener(
                    "change",
                    function() {

                        const selectedIndex =
                            Number(
                                stageSelect.value
                            );


                        const selectedCard =
                            currentCards[
                                selectedIndex
                            ];


                        if (!selectedCard) {
                            return;
                        }


                        machineOeeCurrentFetchedJcV1 =
                            selectedCard;


                        const nextProcessHost =
                            resultHost.querySelector(
                                "#machine-oee-next-process-v1"
                            );


                        if (nextProcessHost) {

                            nextProcessHost.textContent =
                                String(
                                    selectedCard.next_process
                                    || "Store"
                                );
                        }


                        const availableQtyHost =
                            resultHost.querySelector(
                                "#machine-oee-available-qty-v1"
                            );


                        if (availableQtyHost) {

                            availableQtyHost.textContent =
                                String(
                                    selectedCard.available_qty
                                    ??
                                    selectedCard.stage_qty_available
                                    ??
                                    selectedCard.job_card_qty
                                    ??
                                    selectedCard.so_qty
                                    ??
                                    "-"
                                );
                        }
                    }
                );
            }


            return;
        }


        /*
         * IMMEDIATE PREVIOUS PROCESS PENDING
         */
        if (incomingCard) {

            const incomingProcess =
                String(
                    incomingCard.incoming_for_process
                    || incomingCard.next_process
                    || ""
                ).trim();


            /* OEE_ANY_MACHINE_ANY_PROCESS_V1
             * Same on the incoming-material path: the machine you
             * are standing at no longer has to match the category
             * of the process the material is arriving for.
             */


            machineOeeCurrentFetchedJcV1 =
                null;


            machineOeeIncomingCardV1 =
                incomingCard;


            input.value =
                actualJc;


            const requiredQty =
                machineOeeRequiredQtyV1(
                    incomingCard
                );


            resultHost.innerHTML = `

                <div class="jc-state-v1 warning">

                    <div class="jc-state-head-v1">

                        <strong>
                            Receive Material Required
                        </strong>

                        <span class="jc-status-chip-v1">
                            PREVIOUS PROCESS PENDING
                        </span>

                    </div>


                    <div class="jc-state-grid-v1">

                        <div class="jc-info-v1">
                            <span>Job Card</span>
                            <strong>
                                ${machineOeeEscapeV1(
                                    actualJc
                                )}
                            </strong>
                        </div>


                        <div class="jc-info-v1">
                            <span>Previous Process</span>
                            <strong>
                                ${machineOeeEscapeV1(
                                    incomingCard.previous_process_to_complete
                                    || incomingCard.current_process
                                    || "-"
                                )}
                            </strong>
                        </div>


                        <div class="jc-info-v1">
                            <span>Your Process</span>
                            <strong>
                                ${machineOeeEscapeV1(
                                    incomingProcess
                                )}
                            </strong>
                        </div>


                        <div class="jc-info-v1">
                            <span>Required Qty</span>
                            <strong>
                                ${machineOeeEscapeV1(
                                    requiredQty
                                )}
                            </strong>
                        </div>


                        <div class="jc-info-v1">

                            <span>
                                Received Qty
                            </span>

                            <input
                                id="machine-oee-received-qty-v1"
                                class="receive-qty-v1"
                                type="number"
                                min="0"
                                step="1"
                                value="${machineOeeEscapeV1(
                                    requiredQty
                                )}"
                            >

                        </div>


                        <div class="jc-info-v1">
                            <span>Selected Machine</span>
                            <strong>
                                ${machineOeeEscapeV1(
                                    context.machine_no
                                )}
                            </strong>
                        </div>

                    </div>


                    <div class="jc-action-v1">

                        <button
                            type="button"
                            class="jc-receive-btn-v1"
                        >
                            Receive Material
                        </button>

                    </div>

                </div>
            `;


            const receiveButtonV124D =
                resultHost.querySelector(
                    ".jc-receive-btn-v1"
                );


            if (receiveButtonV124D) {

                receiveButtonV124D.addEventListener(
                    "click",
                    function() {

                        machineOeeReceiveMaterialV1();
                    }
                );
            }


            return;
        }


        /* OEE_NO_ZONE_PROCESS_PM_PROMPT_V1_START */
        /*
         * No CURRENT or INCOMING operator card was found.
         *
         * Before showing the old hard-stop, confirm whether this
         * JC has ZERO processes allotted to this CNC/VMC operator.
         *
         * process-change-options returns:
         *   options = allotted processes MINUS routed processes
         *
         * Therefore:
         *   options.length === allotted_count
         *
         * means NONE of the operator's allotted processes are
         * present anywhere in this JC route.
         *
         * Example:
         *   Cutting -> Forging -> Normalising -> Rough Turning
         *   -> Heat Treatment -> ID Grinding -> OD Grinding
         *
         * In that case offer Process Master editing instead of
         * blocking the operator.
         */
        const noZoneItemCodeV1 =
            String(
                fetchData?.job_card?.child_code
                || ""
            ).trim();


        let noZoneRouteV1 =
            false;


        if (noZoneItemCodeV1) {

            try {

                const optionResponseV1 =
                    await fetch(
                        "/api/oee-machine/process-change-options"
                        + "?job_card_no="
                        + encodeURIComponent(
                            actualJc
                        ),
                        {
                            cache:
                                "no-store"
                        }
                    );


                const optionDataV1 =
                    await optionResponseV1.json();


                const allottedCountV1 =
                    Number(
                        optionDataV1?.allotted_count
                        || 0
                    );


                const availableOptionCountV1 =
                    Array.isArray(
                        optionDataV1?.options
                    )
                    ?
                    optionDataV1.options.length
                    :
                    0;


                noZoneRouteV1 =
                    (
                        optionResponseV1.ok
                        &&
                        optionDataV1?.success
                            !== false
                        &&
                        allottedCountV1 > 0
                        &&
                        availableOptionCountV1
                            === allottedCountV1
                    );

            } catch (_) {

                noZoneRouteV1 =
                    false;
            }
        }


        if (false && /* OEE_NO_ZONE_TAKEOVER_OFF_V1 */ noZoneRouteV1) {

            machineOeeCurrentFetchedJcV1 =
                null;

            machineOeeIncomingCardV1 =
                null;


            if (input) {

                input.value =
                    actualJc;
            }


            const noZoneItemV1 =
                (
                    Array.isArray(
                        fetchData?.items
                    )
                    &&
                    fetchData.items.length
                )
                ?
                fetchData.items[0]
                :
                {};


            const noZoneItemNameV1 =
                String(
                    noZoneItemV1?.item_name
                    ||
                    noZoneItemV1?.item_description
                    ||
                    "-"
                ).trim();


            const noZoneWipV1 =
                String(
                    noZoneItemV1?.wip_status
                    || "-"
                ).trim();


            resultHost.innerHTML = `

                <div class="jc-state-v1 warning">

                    <div class="jc-state-head-v1">

                        <strong>
                            No CNC/VMC Process Found
                        </strong>

                        <span class="jc-status-chip-v1">
                            PROCESS ROUTE REQUIRED
                        </span>

                    </div>


                    <div
                        class="jc-state-grid-v1"
                    >

                        <div class="jc-info-v1">

                            <span>
                                Job Card
                            </span>

                            <strong>
                                ${machineOeeEscapeV1(
                                    actualJc
                                )}
                            </strong>

                        </div>


                        <div class="jc-info-v1">

                            <span>
                                Item Code
                            </span>

                            <strong>
                                ${machineOeeEscapeV1(
                                    noZoneItemCodeV1
                                )}
                            </strong>

                        </div>


                        <div class="jc-info-v1">

                            <span>
                                Item / Model
                            </span>

                            <strong>
                                ${machineOeeEscapeV1(
                                    noZoneItemNameV1
                                )}
                            </strong>

                        </div>


                        <!-- OEE_NO_ZONE_ARROW_UI_V2_START -->
                        <div
                            class="jc-info-v1"
                            id="machine-oee-no-zone-route-v2"
                            style="
                                cursor:pointer;
                                position:relative;
                            "
                            title="Edit Process Route"
                        >

                            <span>
                                Current WIP
                            </span>

                            <div
                                style="
                                    display:flex;
                                    align-items:center;
                                    justify-content:space-between;
                                    gap:10px;
                                "
                            >

                                <strong>
                                    ${machineOeeEscapeV1(
                                        noZoneWipV1
                                    )}
                                </strong>

                                <i
                                    class="fa fa-arrow-right"
                                    aria-hidden="true"
                                    style="
                                        color:#64748b;
                                        font-size:16px;
                                    "
                                ></i>

                            </div>

                        </div>
                        <!-- OEE_NO_ZONE_ARROW_UI_V2_END -->

                    </div>


                    <div
                        style="
                            margin-top:12px;
                            padding:11px 13px;
                            border:1px solid #f5d08a;
                            border-radius:8px;
                            background:#fffaf0;
                            color:#7c4a03;
                            font-size:12px;
                            line-height:1.5;
                        "
                    >

                        This Job Card does not contain any
                        CNC/VMC Zone process assigned to you.

                        <br>

                        Do you want to add the required process
                        through Process Master?

                    </div>


                    <div
                        class="jc-action-v1"
                        style="
                            margin-top:12px;
                            display:flex;
                            justify-content:flex-end;
                            gap:10px;
                        "
                    >

                        <button
                            type="button"
                            id="machine-oee-no-zone-cancel-v1"
                            style="
                                border:1px solid #cbd5e1;
                                background:#ffffff;
                                color:#475569;
                                border-radius:7px;
                                padding:8px 14px;
                                font-weight:700;
                                cursor:pointer;
                            "
                        >
                            Cancel
                        </button>




                    </div>

                </div>
            `;


            const editRouteTileV2 =
                document.getElementById(
                    "machine-oee-no-zone-route-v2"
                );


            /* OEE_PM_REDIRECT_OFF_V1 */
            if (false && editRouteTileV2) {

                editRouteTileV2.addEventListener(
                    "click",
                    function() {

                        const paramsV1 =
                            new URLSearchParams();


                        paramsV1.set(
                            "oee_process_edit",
                            noZoneItemCodeV1
                        );


                        paramsV1.set(
                            "jc",
                            actualJc
                        );


                        /*
                         * Zero-zone flow:
                         * Process Master must know the JC's
                         * current WIP so a newly-added CNC/VMC
                         * process can be inserted AFTER it.
                         */
                        paramsV1.set(
                            "oee_current_wip",
                            noZoneWipV1
                        );


                        paramsV1.set(
                            "oee_no_zone",
                            "1"
                        );


                        paramsV1.set(
                            "return_to",
                            window.location.pathname
                            +
                            window.location.search
                            +
                            window.location.hash
                        );


                        window.location.href =
                            "/page2?"
                            +
                            paramsV1.toString();
                    }
                );
            }


            const cancelRouteButtonV1 =
                document.getElementById(
                    "machine-oee-no-zone-cancel-v1"
                );


            if (cancelRouteButtonV1) {

                cancelRouteButtonV1.addEventListener(
                    "click",
                    function() {

                        resultHost.innerHTML =
                            "";

                        if (input) {

                            input.value =
                                "";

                            input.focus();
                        }
                    }
                );
            }


            return;
        }
        /* OEE_NO_ZONE_PROCESS_PM_PROMPT_V1_END */


        /* OEE_ROUTE_RUN_ANY_STAGE_V1
         *
         * The old hard-stop refused every job card whose
         * material is not sitting at one of this operator's
         * processes. The operator may legitimately be running
         * that process right now, so instead of refusing, the
         * screen offers the ordinary Process / Setup dropdown.
         * The run that follows is an OEE entry only: it records
         * time, output, losses and OEE, and leaves the route,
         * the WIP status and the quantity ledger untouched.
         */
        const fallbackItemV1 =
            (
                Array.isArray(fetchData?.items)
                && fetchData.items.length
            )
                ? fetchData.items[0]
                : {};

        const fallbackNameV1 =
            String(
                fallbackItemV1?.item_name
                || fallbackItemV1?.item_description
                || ""
            ).trim();

        try {
            resultHost.style.display = "";
        } catch (_) {}

        resultHost.innerHTML =
            '<div id="oee-anystage-v1">'
            + '<div id="machine-oee-process-change-v1"></div>'
            + '</div>';

        try {
            const itemCellA1 =
                document.getElementById(
                    "machine-oee-jc-item-v2"
                );

            if (itemCellA1) {
                itemCellA1.textContent =
                    fallbackNameV1 || "\u2014";
            }
        } catch (_) {}

        try {
            if (
                typeof machineOeeLoadProcessChangeV1
                === "function"
            ) {
                machineOeeLoadProcessChangeV1(
                    actualJc,
                    "current"
                );
            }
        } catch (_) {}

        return;

    } catch (error) {

        ERP.toast(
            error.message
            || "Unable to fetch Job Card.",
            "error"
        );
    }
}


/* MACHINE_OEE_JC_FETCH_V1_END */


/* MACHINE_OEE_AUTO_JC_FALLBACK_V1_START */
/* Phase 2 Auto-JC for OEE - item-code fallback flow */

let machineOeeItemEntryStateV1 = null;


async function machineOeeAutoJcFallbackV1(enteredJc, resultHost, input) {

    machineOeeItemEntryStateV1 = {
        enteredJc: enteredJc,
        itemCode: null,
        itemData: null
    };


    resultHost.innerHTML = `

        <div class="jc-state-v1 warning">

            <div class="jc-state-head-v1">

                <strong>
                    Job Card ${machineOeeEscapeV1(enteredJc)} not found in MES.
                </strong>

                <span class="jc-status-chip-v1">
                    ITEM CODE ENTRY
                </span>

            </div>


            <div class="upcoming">

                <span>
                    Please enter the item code from the physical Job Card copy in the box above and click Fetch again.
                </span>

                <div style="margin-top:10px;">
                    <a href="#" id="machine-oee-item-cancel-v1" style="color:#0d6efd;text-decoration:underline;font-size:0.9em;">Cancel and enter a different Job Card</a>
                </div>

            </div>

        </div>
    `;


    if (input) {
        input.value = "";
        input.placeholder = "Enter item code from physical copy";
        input.focus();
    }


    machineOeeBindItemCancelV1();


    ERP.toast(
        "JC not in MES. Enter item code to auto-create.",
        "warn"
    );
}


function machineOeeBindItemCancelV1() {

    const cancelLink =
        document.getElementById("machine-oee-item-cancel-v1");

    if (cancelLink) {
        cancelLink.addEventListener(
            "click",
            function (ev) {
                ev.preventDefault();
                machineOeeItemEntryResetV1();
            }
        );
    }
}


function machineOeeItemEntryResetV1() {

    machineOeeItemEntryStateV1 = null;

    const input =
        document.getElementById("machine-oee-jc-input");

    const resultHost =
        document.getElementById("machine-oee-jc-result-v1");

    if (input) {
        input.value = "";
        input.placeholder = "";
        input.focus();
    }

    if (resultHost) {
        resultHost.innerHTML = "";
    }
}


async function machineOeeItemLookupV1(itemCode, resultHost, input) {

    if (!machineOeeItemEntryStateV1) {
        return;
    }


    const trimmedCode = String(itemCode || "").trim();


    if (!trimmedCode) {
        ERP.toast("Please enter item code.", "warn");
        input?.focus();
        return;
    }


    resultHost.innerHTML = `
        <div class="upcoming">
            <strong>Looking up item ${machineOeeEscapeV1(trimmedCode)}...</strong>
            <span>Please wait.</span>
        </div>
    `;


    try {

        const lookupResponse =
            await fetch(
                "/api/oee/item-lookup?item_code="
                + encodeURIComponent(trimmedCode),
                { cache: "no-store" }
            );


        const lookupData = await lookupResponse.json();


        const itemMissing =
            !lookupResponse.ok
            ||
            (lookupData.found === false && lookupData.stage === "item")
            ||
            lookupData.success === false;

        if (itemMissing) {

            const msg =
                lookupData.error
                || lookupData.message
                || `Item ${trimmedCode} not found.`;

            ERP.toast(msg, "error");

            resultHost.innerHTML = `
                <div class="jc-state-v1 warning">
                    <div class="jc-state-head-v1">
                        <strong>Item ${machineOeeEscapeV1(trimmedCode)} not found.</strong>
                        <span class="jc-status-chip-v1">TRY AGAIN</span>
                    </div>
                    <div class="upcoming">
                        <span>${machineOeeEscapeV1(msg)}</span>
                        <div style="margin-top:10px;">
                            <a href="#" id="machine-oee-item-cancel-v1" style="color:#0d6efd;text-decoration:underline;font-size:0.9em;">Cancel and enter a different Job Card</a>
                        </div>
                    </div>
                </div>
            `;

            machineOeeBindItemCancelV1();

            if (input) {
                input.value = "";
                input.focus();
            }
            return;
        }


        machineOeeItemEntryStateV1.itemCode = trimmedCode;
        machineOeeItemEntryStateV1.itemData = lookupData;


        const processes = Array.isArray(lookupData.processes) ? lookupData.processes : [];

        const hasProcessMaster =
            lookupData.has_process_master === true
            ||
            processes.length > 0;


        if (!hasProcessMaster) {

            machineOeeItemEntryStateV1.mode = "manual";
            machineOeeItemEntryStateV1.manualChain = [];

            machineOeeManualEntryRenderV1(
                trimmedCode,
                lookupData,
                resultHost,
                input
            );

            return;
        }


        const itemDesc     = lookupData.item_description || lookupData.model_name || "";
        const itemMaterial = lookupData.material || "";
        const itemSize     = lookupData.size || "";
        const paddedJc     = String(machineOeeItemEntryStateV1.enteredJc).padStart(10, "0");


        /* Auto-select process by operator machine category */
        const machineCategory =
            String(
                (window.NMTG_MACHINE_OEE_CONTEXT
                    && window.NMTG_MACHINE_OEE_CONTEXT.machine_category)
                || ""
            ).trim().toUpperCase();


        let autoProcessName = null;
        let autoProcessIndex = -1;

        for (let i = 0; i < processes.length; i++) {
            const pName =
                typeof processes[i] === "string"
                    ? processes[i]
                    : (processes[i].process_name || processes[i].name || "");
            const cat =
                typeof machineOeeProcessCategoryV1 === "function"
                    ? String(machineOeeProcessCategoryV1(pName) || "").trim().toUpperCase()
                    : "";
            if (cat && machineCategory && cat === machineCategory) {
                autoProcessName = pName;
                autoProcessIndex = i;
                break;
            }
        }


        const machineNo =
            String(
                (window.NMTG_MACHINE_OEE_CONTEXT
                    && window.NMTG_MACHINE_OEE_CONTEXT.machine_no)
                || "Machine"
            );

        /* Strip a repeated "Size:" prefix if present in the DB value */
        const cleanSize =
            String(itemSize || "").replace(/^\s*Size\s*:\s*/i, "");

        const inlineInputStyle =
            "width:100%;border:0;background:transparent;padding:0;margin:0;"
            + "font-family:inherit;font-size:12px;font-weight:700;color:#172235;outline:none;";

        if (!autoProcessName) {

            /* OEE_NO_MATCHING_PROCESS_DROPDOWN_V1
             * No CNC/VMC process on the item's chain.
             * Instead of blocking, show a card with the
             * process-change dropdown so the operator
             * can pick any allotted process and start.
             */

            /* No matching CNC/VMC process:
             * Auto-JC route must start empty and be built only
             * from the operator's process selections.
             */

            resultHost.innerHTML = `
                <div class="jc-state-v1 success">

                    <div class="jc-state-head-v1">
                        <strong>Item ${machineOeeEscapeV1(trimmedCode)} found. Select process and start.</strong>
                        <span class="jc-status-chip-v1">AUTO-JC READY</span>
                    </div>

                    <div class="jc-state-grid-v1">

                        <div class="jc-info-v1">
                            <span>Item</span>
                            <strong>${machineOeeEscapeV1(itemDesc || "-")}</strong>
                        </div>

                        <div class="jc-info-v1">
                            <span>Size</span>
                            <strong>${machineOeeEscapeV1(cleanSize || "-")}</strong>
                        </div>

                        <div class="jc-info-v1">
                            <span>Process Route</span>
                            <strong id="machine-oee-auto-route-v1" style="font-size:0.85em;">-</strong>
                        </div>

                        <div class="jc-info-v1">
                            <span>JC No</span>
                            <strong><input type="text" id="machine-oee-auto-jc-v1" value="${machineOeeEscapeV1(paddedJc)}" style="${inlineInputStyle}" /></strong>
                        </div>

                        <div class="jc-info-v1">
                            <span>Quantity</span>
                            <strong><input type="number" id="machine-oee-auto-qty-v1" min="1" step="1" placeholder="Enter qty" style="${inlineInputStyle}" /></strong>
                        </div>

                        <div class="jc-info-v1">
                            <span>Machine</span>
                            <strong>${machineOeeEscapeV1(machineNo)}</strong>
                        </div>

                    </div>

                    <input type="hidden" id="machine-oee-auto-process-v1" value="" />

                    <!-- OEE_PROCESS_CHANGE_V1 -->
                    <div id="machine-oee-process-change-v1"></div>

                    <div class="jc-action-v1">
                        <a href="#" id="machine-oee-item-cancel-v1" style="align-self:center;color:#64748b;text-decoration:underline;font-size:11px;font-weight:700;">Cancel</a>
                        <button type="button" id="machine-oee-auto-submit-v1" class="machine-start-btn-v1">
                            <i class="fa fa-play-circle" style="margin-right:6px;" aria-hidden="true"></i>Start on ${machineOeeEscapeV1(machineNo)}
                        </button>
                    </div>

                </div>
            `;

            const noMatchSubmitBtn =
                document.getElementById("machine-oee-auto-submit-v1");
            if (noMatchSubmitBtn) {
                noMatchSubmitBtn.addEventListener("click", function () {
                    machineOeeAutoJcSubmitV1();
                });
            }

            machineOeeBindItemCancelV1();

            // OEE_PROCESS_CHANGE_V1
            if (typeof machineOeeLoadProcessChangeV1 === "function") {
                machineOeeLoadProcessChangeV1(paddedJc, "auto_route");
            }

            const noMatchQtyInput =
                document.getElementById("machine-oee-auto-qty-v1");
            if (noMatchQtyInput) {
                noMatchQtyInput.focus();
            }

            return;
        }


        const precedingList =
            processes
                .slice(0, autoProcessIndex)
                .map(function (p) {
                    return typeof p === "string" ? p : (p.process_name || p.name || "");
                })
                .filter(function (s) { return s && s.length > 0; });

        const precedingText =
            precedingList.length > 0
                ? precedingList.join(", ")
                : "None";




        resultHost.innerHTML = `
            <div class="jc-state-v1 success">

                <div class="jc-state-head-v1">
                    <strong>Item ${machineOeeEscapeV1(trimmedCode)} found. Confirm and start.</strong>
                    <span class="jc-status-chip-v1">AUTO-JC READY</span>
                </div>


                <div class="jc-state-grid-v1">

                    <div class="jc-info-v1">
                        <span>Item</span>
                        <strong>${machineOeeEscapeV1(itemDesc || "-")}</strong>
                    </div>

                    <div class="jc-info-v1">
                        <span>Size</span>
                        <strong>${machineOeeEscapeV1(cleanSize || "-")}</strong>
                    </div>

                    <div class="jc-info-v1">
                        <span>Current Process</span>
                        <strong>${machineOeeEscapeV1(autoProcessName)}</strong>
                    </div>

                    <div class="jc-info-v1">
                        <span>JC No</span>
                        <strong><input type="text" id="machine-oee-auto-jc-v1" value="${machineOeeEscapeV1(paddedJc)}" style="${inlineInputStyle}" /></strong>
                    </div>

                    <div class="jc-info-v1">
                        <span>Quantity</span>
                        <strong><input type="number" id="machine-oee-auto-qty-v1" min="1" step="1" placeholder="Enter qty" style="${inlineInputStyle}" /></strong>
                    </div>

                    <div class="jc-info-v1">
                        <span>Machine</span>
                        <strong>${machineOeeEscapeV1(machineNo)}</strong>
                    </div>

                </div>

                <input type="hidden" id="machine-oee-auto-process-v1" value="${machineOeeEscapeV1(autoProcessName)}" />

                <!-- OEE_PROCESS_CHANGE_V1 -->
                <div id="machine-oee-process-change-v1"></div>

                <div class="jc-action-v1">
                    <a href="#" id="machine-oee-item-cancel-v1" style="align-self:center;color:#64748b;text-decoration:underline;font-size:11px;font-weight:700;">Cancel</a>
                    <button type="button" id="machine-oee-auto-submit-v1" class="machine-start-btn-v1">
                        <i class="fa fa-play-circle" style="margin-right:6px;" aria-hidden="true"></i>Start on ${machineOeeEscapeV1(machineNo)}
                    </button>
                </div>

            </div>
        `;


        const submitBtn =
            document.getElementById("machine-oee-auto-submit-v1");
        if (submitBtn) {
            submitBtn.addEventListener("click", function () {
                machineOeeAutoJcSubmitV1();
            });
        }

        machineOeeBindItemCancelV1();

        // OEE_PROCESS_CHANGE_V1
        if (typeof machineOeeLoadProcessChangeV1 === "function") {
            machineOeeLoadProcessChangeV1(paddedJc);
        }

        const qtyInput =
            document.getElementById("machine-oee-auto-qty-v1");
        if (qtyInput) {
            qtyInput.focus();
        }

    } catch (err) {

        ERP.toast(
            err.message
            || `Unable to look up item ${trimmedCode}.`,
            "error"
        );
    }
}


async function machineOeeAutoJcSubmitV1() {

    const state = machineOeeItemEntryStateV1;

    if (!state || !state.itemCode) {
        ERP.toast("No item selected.", "error");
        return;
    }


    /* Read the editable JC from the item panel (falls back to originally entered JC) */
    const jcInputEditableEl =
        document.getElementById("machine-oee-auto-jc-v1");
    const editableJc =
        String((jcInputEditableEl && jcInputEditableEl.value) || state.enteredJc || "").trim();

    if (!editableJc || !/\d/.test(editableJc)) {
        ERP.toast("Please enter a valid Job Card number.", "warn");
        if (jcInputEditableEl) { jcInputEditableEl.focus(); }
        return;
    }


    const processSel =
        document.getElementById("machine-oee-auto-process-v1");
    const qtyInput =
        document.getElementById("machine-oee-auto-qty-v1");
    const submitBtn =
        document.getElementById("machine-oee-auto-submit-v1");


    let currentProcess =
        String(processSel?.value || "").trim();

    // OEE_PROCESS_CHANGE_V1
    // If no auto-detected process (hidden input empty),
    // use the operator's Change Current Process selection.
    if (
        !currentProcess
        && typeof machineOeeProcessChangeSelectionsV1
            === "function"
    ) {
        const pcSel =
            machineOeeProcessChangeSelectionsV1();
        if (
            pcSel
            && Array.isArray(pcSel.change_current)
            && pcSel.change_current.length > 0
        ) {
            currentProcess = String(
                pcSel.change_current[0] || ""
            ).trim();
        }
    }

    const qty =
        parseInt(String(qtyInput?.value || "0").trim(), 10);


    if (!currentProcess) {
        ERP.toast(
            "Please select a process from the dropdown.",
            "warn"
        );
        return;
    }

    if (!qty || qty < 1) {
        ERP.toast("Please enter a valid quantity.", "warn");
        qtyInput?.focus();
        return;
    }


    if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<i class="fa fa-spinner fa-spin" style="margin-right:6px;" aria-hidden="true"></i>Starting...';
    }


    try {

        const context = window.NMTG_MACHINE_OEE_CONTEXT || {};


        const createResponse =
            await fetch(
                "/api/oee/auto-jc/create",
                {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    cache: "no-store",
                    body: JSON.stringify({
                        job_card_no: editableJc,
                        item_code: state.itemCode,
                        item_description: (state.itemData && (state.itemData.item_description || state.itemData.model_name)) || "",
                        material: (state.itemData && state.itemData.material) || "",
                        size: (state.itemData && state.itemData.size) || "",
                        processes: /* AUTO_JC_SELECTED_ROUTE_V1 */ String(processSel?.value || "").trim() ? ((state.itemData && Array.isArray(state.itemData.processes)) ? state.itemData.processes.map(function (p) { return typeof p === "string" ? p : (p.process_name || p.name || ""); }).filter(function (s) { return s && s.length > 0; }) : []) : (function () { const pcSel = (typeof machineOeeProcessChangeSelectionsV1 === "function") ? (machineOeeProcessChangeSelectionsV1() || {}) : {}; const route = []; function addProcess(name) { name = String(name || "").trim(); if (name && route.indexOf(name) < 0) { route.push(name); } } addProcess(currentProcess); if (Array.isArray(pcSel.change_next)) { pcSel.change_next.forEach(addProcess); } return route; })(),
                        current_process: currentProcess,
                        qty: qty,
                        is_manual: false,
                        zone: context.zone || "",
                        machine_code: context.machine_code || null,
                        machine_category: context.machine_category || null
                    })
                }
            );


        const createData = await createResponse.json();


        if (
            !createResponse.ok
            ||
            createData.success === false
        ) {
            throw new Error(
                createData.error
                || createData.message
                || "Failed to create Auto-JC."
            );
        }


        const newJcNo =
            String(
                createData.job_card_no
                || createData.jc_no
                || String(editableJc).padStart(10, "0")
            ).trim();


        ERP.toast(
            `Auto-JC ${newJcNo} created. Loading...`,
            "success"
        );


        machineOeeItemEntryStateV1 = null;

        const input =
            document.getElementById("machine-oee-jc-input");

        if (input) {
            input.placeholder = "";
            input.value = newJcNo;
        }


        // AUTO_JC_CREATE_AND_START_V1
        // Create Auto-JC -> fetch it -> immediately start the machine run.
        await machineOeeFetchJcV1();

        if (!machineOeeCurrentFetchedJcV1) {
            throw new Error("Auto-JC was created but could not be prepared for machine start.");
        }

        await machineOeeStartRunV1();

    } catch (err) {

        ERP.toast(
            err.message || "Failed to create Auto-JC.",
            "error"
        );

        if (submitBtn) {
            const _restoreMachineNo =
                String(
                    (window.NMTG_MACHINE_OEE_CONTEXT
                        && window.NMTG_MACHINE_OEE_CONTEXT.machine_no)
                    || "Machine"
                );
            submitBtn.disabled = false;
            submitBtn.innerHTML =
                '<i class="fa fa-play-circle" style="margin-right:6px;" aria-hidden="true"></i>Start on '
                + machineOeeEscapeV1(_restoreMachineNo);
        }
    }
}

/* AUTO_OEE_MANUAL_ENTRY_V1_START */

const MACHINE_OEE_MANUAL_PROCESS_SUGGESTIONS_V1 = [
    "Cutting",
    "Rough Turning",
    "Finish Operation",
    "VMC Machining",
    "Grinding",
    "Inspection",
    "Assembly",
    "Store"
];


function machineOeeManualEntryRenderV1(itemCode, lookupData, resultHost, input) {

    const machineNo =
        String(
            (window.NMTG_MACHINE_OEE_CONTEXT
                && window.NMTG_MACHINE_OEE_CONTEXT.machine_no)
            || "Machine"
        );

    const paddedJc =
        String(machineOeeItemEntryStateV1.enteredJc).padStart(10, "0");

    const itemNamePrefill =
        String(lookupData.item_description || lookupData.model_name || "").trim();

    const inlineInputStyle =
        "width:100%;border:0;background:transparent;padding:0;margin:0;"
        + "font-family:inherit;font-size:12px;font-weight:700;color:#172235;outline:none;";

    const datalistOptions =
        MACHINE_OEE_MANUAL_PROCESS_SUGGESTIONS_V1
            .map(function (name) {
                return `<option value="${machineOeeEscapeV1(name)}"></option>`;
            })
            .join("");

    const quickAddChips =
        MACHINE_OEE_MANUAL_PROCESS_SUGGESTIONS_V1
            .map(function (name) {
                return `<button type="button" class="oee-manual-quickadd-v1" data-process="${machineOeeEscapeV1(name)}" style="padding:4px 10px;border:1px solid #cbd5e1;border-radius:999px;background:#f8fafc;font-size:11px;font-weight:700;color:#334155;cursor:pointer;">+ ${machineOeeEscapeV1(name)}</button>`;
            })
            .join(" ");


    resultHost.innerHTML = `
        <div class="jc-state-v1 warning">

            <div class="jc-state-head-v1">
                <strong>Item ${machineOeeEscapeV1(itemCode)} - Manual Entry</strong>
                <span class="jc-status-chip-v1" style="background:#fef3c7;color:#92400e;">MANUAL - SUPERVISOR REVIEW</span>
            </div>


            <div class="jc-state-grid-v1">

                <div class="jc-info-v1">
                    <span>Item Name</span>
                    <strong><input type="text" id="machine-oee-manual-item-name-v1" value="${machineOeeEscapeV1(itemNamePrefill)}" style="${inlineInputStyle}" /></strong>
                </div>

                <div class="jc-info-v1">
                    <span>JC No</span>
                    <strong><input type="text" id="machine-oee-manual-jc-v1" value="${machineOeeEscapeV1(paddedJc)}" style="${inlineInputStyle}" /></strong>
                </div>

                <div class="jc-info-v1">
                    <span>Machine</span>
                    <strong>${machineOeeEscapeV1(machineNo)}</strong>
                </div>

            </div>


            <div style="margin-top:12px;padding:10px;border:1px solid #cbd5e1;border-radius:8px;background:#ffffff;">

                <div style="font-size:11px;font-weight:900;color:#475569;text-transform:uppercase;margin-bottom:8px;">
                    Process Chain (add in order the operator ran them)
                </div>

                <div style="display:flex;gap:6px;align-items:center;margin-bottom:8px;">
                    <input type="text" id="machine-oee-manual-process-input-v1" list="machine-oee-manual-process-datalist-v1" placeholder="Type or pick a process..." style="flex:1;padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:12px;" />
                    <datalist id="machine-oee-manual-process-datalist-v1">${datalistOptions}</datalist>
                    <button type="button" id="machine-oee-manual-process-add-btn-v1" style="padding:6px 12px;border:0;border-radius:6px;background:#173d68;color:#fff;font-weight:700;font-size:12px;cursor:pointer;">+ Add</button>
                </div>

                <div style="display:flex;flex-wrap:wrap;gap:4px;margin-bottom:10px;">
                    ${quickAddChips}
                </div>

                <div id="machine-oee-manual-chain-list-v1"></div>

                <input type="hidden" id="machine-oee-manual-current-process-v1" value="" />

            </div>


            <div class="jc-state-grid-v1" style="margin-top:10px;grid-template-columns:1fr;">
                <div class="jc-info-v1">
                    <span>Quantity</span>
                    <strong><input type="number" id="machine-oee-manual-qty-v1" min="1" step="1" placeholder="Enter qty" style="${inlineInputStyle}" /></strong>
                </div>
            </div>


            <div class="jc-action-v1">
                <a href="#" id="machine-oee-item-cancel-v1" style="align-self:center;color:#64748b;text-decoration:underline;font-size:11px;font-weight:700;">Cancel</a>
                <button type="button" id="machine-oee-manual-submit-v1" class="machine-start-btn-v1" disabled>
                    <i class="fa fa-play-circle" style="margin-right:6px;" aria-hidden="true"></i>Start on ${machineOeeEscapeV1(machineNo)}
                </button>
            </div>


            <div style="margin-top:10px;padding:8px 10px;background:#fef3c7;border-left:3px solid #f59e0b;border-radius:6px;font-size:11px;color:#78350f;">
                <strong>Note:</strong> This JC will be logged in the supervisor review queue.
            </div>

        </div>
    `;


    const addBtn = document.getElementById("machine-oee-manual-process-add-btn-v1");
    const processInput = document.getElementById("machine-oee-manual-process-input-v1");
    if (addBtn && processInput) {
        addBtn.addEventListener("click", function () {
            machineOeeManualChainAddV1(String(processInput.value || "").trim());
            processInput.value = "";
            processInput.focus();
        });
        processInput.addEventListener("keydown", function (ev) {
            if (ev.key === "Enter") {
                ev.preventDefault();
                addBtn.click();
            }
        });
    }

    document.querySelectorAll(".oee-manual-quickadd-v1").forEach(function (btn) {
        btn.addEventListener("click", function () {
            machineOeeManualChainAddV1(String(btn.dataset.process || "").trim());
        });
    });

    const submitBtn = document.getElementById("machine-oee-manual-submit-v1");
    if (submitBtn) {
        submitBtn.addEventListener("click", function () {
            machineOeeManualJcSubmitV1();
        });
    }

    machineOeeBindItemCancelV1();

    machineOeeManualChainRenderV1();

    const itemNameInput = document.getElementById("machine-oee-manual-item-name-v1");
    if (itemNameInput && !itemNamePrefill) {
        itemNameInput.focus();
    } else if (processInput) {
        processInput.focus();
    }
}


function machineOeeManualChainAddV1(name) {

    const clean = String(name || "").trim();
    if (!clean) {
        ERP.toast("Type or pick a process name first.", "warn");
        return;
    }
    if (!machineOeeItemEntryStateV1 || !Array.isArray(machineOeeItemEntryStateV1.manualChain)) {
        return;
    }
    const already =
        machineOeeItemEntryStateV1.manualChain.some(function (p) {
            return String(p).trim().toLowerCase() === clean.toLowerCase();
        });
    if (already) {
        ERP.toast(`"${clean}" is already in the chain.`, "warn");
        return;
    }

    machineOeeItemEntryStateV1.manualChain.push(clean);
    machineOeeManualChainRenderV1();
}


function machineOeeManualChainRemoveV1(index) {

    if (!machineOeeItemEntryStateV1 || !Array.isArray(machineOeeItemEntryStateV1.manualChain)) {
        return;
    }
    machineOeeItemEntryStateV1.manualChain.splice(index, 1);
    machineOeeManualChainRenderV1();
}


function machineOeeManualChainRenderV1() {

    const listEl = document.getElementById("machine-oee-manual-chain-list-v1");
    const currentEl = document.getElementById("machine-oee-manual-current-process-v1");
    const submitBtn = document.getElementById("machine-oee-manual-submit-v1");

    if (!listEl) { return; }

    const chain =
        (machineOeeItemEntryStateV1 && Array.isArray(machineOeeItemEntryStateV1.manualChain))
            ? machineOeeItemEntryStateV1.manualChain
            : [];

    const machineCategory =
        String(
            (window.NMTG_MACHINE_OEE_CONTEXT
                && window.NMTG_MACHINE_OEE_CONTEXT.machine_category)
            || ""
        ).trim().toUpperCase();

    let currentProcessName = "";
    for (let i = 0; i < chain.length; i++) {
        const cat =
            typeof machineOeeProcessCategoryV1 === "function"
                ? String(machineOeeProcessCategoryV1(chain[i]) || "").trim().toUpperCase()
                : "";
        if (cat && machineCategory && cat === machineCategory) {
            currentProcessName = chain[i];
            break;
        }
    }

    if (currentEl) { currentEl.value = currentProcessName; }

    if (chain.length === 0) {
        listEl.innerHTML = `<div style="padding:8px;color:#94a3b8;font-size:11px;font-style:italic;">No processes yet. Add at least one machining stage.</div>`;
    } else {
        listEl.innerHTML = chain
            .map(function (p, idx) {
                const isCurrent = (p === currentProcessName);
                const currentBadge = isCurrent
                    ? ` <span style="color:#166534;font-weight:900;font-size:10px;margin-left:6px;">&larr; CURRENT</span>`
                    : "";
                return `
                    <div style="display:flex;align-items:center;gap:8px;padding:6px 8px;background:${isCurrent ? "#dcfce7" : "#f8fafc"};border:1px solid ${isCurrent ? "#86efac" : "#e2e8f0"};border-radius:6px;margin-bottom:4px;">
                        <span style="font-weight:900;color:#475569;font-size:11px;min-width:20px;">${idx + 1}.</span>
                        <span style="flex:1;font-size:12px;color:#172235;font-weight:700;">${machineOeeEscapeV1(p)}${currentBadge}</span>
                        <button type="button" class="oee-manual-chain-remove-v1" data-index="${idx}" style="border:0;background:transparent;color:#dc2626;cursor:pointer;font-size:14px;padding:2px 6px;" title="Remove">&times;</button>
                    </div>
                `;
            })
            .join("");

        listEl.querySelectorAll(".oee-manual-chain-remove-v1").forEach(function (btn) {
            btn.addEventListener("click", function () {
                machineOeeManualChainRemoveV1(parseInt(btn.dataset.index, 10));
            });
        });
    }

    if (submitBtn) {
        submitBtn.disabled = !currentProcessName;
        submitBtn.title = currentProcessName
            ? ""
            : `Add a ${machineCategory} Machining stage to enable Start.`;
    }
}


async function machineOeeManualJcSubmitV1() {

    const state = machineOeeItemEntryStateV1;
    if (!state || state.mode !== "manual") {
        ERP.toast("Manual entry state lost.", "error");
        return;
    }

    const itemNameEl = document.getElementById("machine-oee-manual-item-name-v1");
    const jcInputEl = document.getElementById("machine-oee-manual-jc-v1");
    const qtyEl = document.getElementById("machine-oee-manual-qty-v1");
    const currentEl = document.getElementById("machine-oee-manual-current-process-v1");
    const submitBtn = document.getElementById("machine-oee-manual-submit-v1");

    const itemName = String((itemNameEl && itemNameEl.value) || "").trim();
    const editableJc = String((jcInputEl && jcInputEl.value) || state.enteredJc || "").trim();
    const qty = parseInt(String((qtyEl && qtyEl.value) || "0").trim(), 10);
    const currentProcess = String((currentEl && currentEl.value) || "").trim();
    const chain =
        Array.isArray(state.manualChain) ? state.manualChain.slice() : [];

    if (!itemName) {
        ERP.toast("Item name is required.", "warn");
        if (itemNameEl) { itemNameEl.focus(); }
        return;
    }
    if (!editableJc || !/\d/.test(editableJc)) {
        ERP.toast("Please enter a valid Job Card number.", "warn");
        if (jcInputEl) { jcInputEl.focus(); }
        return;
    }
    if (chain.length === 0) {
        ERP.toast("Add at least one process to the chain.", "warn");
        return;
    }
    if (!currentProcess) {
        const machineCategory =
            String(
                (window.NMTG_MACHINE_OEE_CONTEXT
                    && window.NMTG_MACHINE_OEE_CONTEXT.machine_category)
                || ""
            ).trim().toUpperCase();
        ERP.toast(`Add a ${machineCategory} Machining stage matching your machine.`, "warn");
        return;
    }
    if (!qty || qty < 1) {
        ERP.toast("Please enter a valid quantity.", "warn");
        if (qtyEl) { qtyEl.focus(); }
        return;
    }

    if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<i class="fa fa-spinner fa-spin" style="margin-right:6px;" aria-hidden="true"></i>Starting...';
    }

    try {
        const context = window.NMTG_MACHINE_OEE_CONTEXT || {};

        const createResponse =
            await fetch(
                "/api/oee/auto-jc/create",
                {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    cache: "no-store",
                    body: JSON.stringify({
                        job_card_no: editableJc,
                        item_code: state.itemCode,
                        item_description: itemName,
                        material: (state.itemData && state.itemData.material) || "",
                        size: (state.itemData && state.itemData.size) || "",
                        processes: chain,
                        current_process: currentProcess,
                        qty: qty,
                        is_manual: true,
                        zone: context.zone || "",
                        machine_code: context.machine_code || null,
                        machine_category: context.machine_category || null
                    })
                }
            );

        const createData = await createResponse.json();

        if (!createResponse.ok || createData.success === false) {
            throw new Error(
                createData.error
                || createData.message
                || "Failed to create Manual Auto-JC."
            );
        }

        const newJcNo =
            String(
                createData.job_card_no
                || createData.jc_no
                || String(editableJc).padStart(10, "0")
            ).trim();

        ERP.toast(
            `Manual Auto-JC ${newJcNo} created and queued for supervisor review.`,
            "success"
        );

        machineOeeItemEntryStateV1 = null;

        const input = document.getElementById("machine-oee-jc-input");
        if (input) {
            input.placeholder = "";
            input.value = newJcNo;
        }

        await machineOeeFetchJcV1();

    } catch (err) {
        ERP.toast(
            err.message || "Failed to create Manual Auto-JC.",
            "error"
        );

        if (submitBtn) {
            const _restoreMachineNo =
                String(
                    (window.NMTG_MACHINE_OEE_CONTEXT
                        && window.NMTG_MACHINE_OEE_CONTEXT.machine_no)
                    || "Machine"
                );
            submitBtn.disabled = false;
            submitBtn.innerHTML =
                '<i class="fa fa-play-circle" style="margin-right:6px;" aria-hidden="true"></i>Start on '
                + machineOeeEscapeV1(_restoreMachineNo);
        }
    }
}

/* AUTO_OEE_MANUAL_ENTRY_V1_END */


/* MACHINE_OEE_AUTO_JC_FALLBACK_V1_END */




/* MACHINE_OEE_RECEIVE_MATERIAL_V1_START */
/* OEE_TOOL_RECEIVE_FIX_V124D */

async function machineOeeReceiveMaterialV1() {

    const card =
        machineOeeIncomingCardV1;


    if (!card) {
        return;
    }


    const qtyInput =
        document.getElementById(
            "machine-oee-received-qty-v1"
        );


    const requiredQty =
        machineOeeRequiredQtyV1(
            card
        );


    const receivedQty =
        Number(
            qtyInput?.value
            || 0
        );


    if (
        !Number.isInteger(
            receivedQty
        )
        ||
        receivedQty <= 0
    ) {

        ERP.toast("Enter valid Received Qty.", "warn");

        qtyInput?.focus();

        return;
    }


    if (
        receivedQty
        !== requiredQty
    ) {

        ERP.toast(`Full Qty ${requiredQty} must be received.`, "warn");

        qtyInput?.focus();

        return;
    }


    const incomingProcess =
        String(
            card.incoming_for_process
            || card.next_process
            || ""
        ).trim();


    if (!incomingProcess) {

        ERP.toast("Incoming CNC/VMC process was not found.", "error");

        return;
    }


    const resultHost =
        document.getElementById(
            "machine-oee-jc-result-v1"
        );


    resultHost.innerHTML = `

        <div class="upcoming">

            <strong>
                Receiving Material...
            </strong>

            <span>
                Please wait.
            </span>

        </div>
    `;


    try {

        const response =
            await fetch(
                "/api/wip/update",
                {
                    method:"POST",

                    headers:{
                        "Content-Type":
                            "application/json"
                    },

                    body:JSON.stringify({
                        job_card_no:
                            card.job_card_no,

                        item_name:
                            card.item_name,

                        new_stage:
                            incomingProcess,

                        incoming_receipt:
                            true,

                        received_qty:
                            receivedQty,

                        stage_remark:
                            `Material received by CNC/VMC operator. `
                            +
                            `Received Qty ${receivedQty}/${requiredQty}.`
                    })
                }
            );


        const data =
            await response.json();


        if (
            !response.ok
            ||
            data.success === false
        ) {

            throw new Error(
                data.error
                || data.message
                || "Receive Material failed."
            );
        }


        machineOeeIncomingCardV1 =
            null;


        /*
         * Re-fetch same JC.
         * It should now appear as current CNC/VMC.
         */
        await machineOeeFetchJcV1();


    } catch (error) {

        ERP.toast(
            error.message
            || "Receive Material failed.",
            "error"
        );
    }
}


window.machineOeeReceiveMaterialV1 =
    machineOeeReceiveMaterialV1;


/* ---------------------------------------------------------
 * EVENTS
 * --------------------------------------------------------- */

const machineOeeFetchButtonV1 =
    document.getElementById(
        "machine-oee-fetch-btn"
    );


const machineOeeJcInputV1 =
    document.getElementById(
        "machine-oee-jc-input"
    );


if (machineOeeFetchButtonV1) {

    machineOeeFetchButtonV1.addEventListener(
        "click",
        machineOeeFetchJcV1
    );
}


if (machineOeeJcInputV1) {

    machineOeeJcInputV1.addEventListener(
        "keydown",
        function(event) {

            if (
                event.key
                === "Enter"
            ) {

                event.preventDefault();

                machineOeeFetchJcV1();
            }
        }
    );


    /* AUTO_FETCH_ON_COMPLETE_JC_V1
     * Fires automatically when operator types
     * a complete 6-digit or 10-digit JC number.
     * 350ms debounce prevents mid-typing triggers.
     */
    let _jcAutoFetchTimerV1 = null;

    machineOeeJcInputV1.addEventListener(
        "input",
        function() {

            clearTimeout(_jcAutoFetchTimerV1);

            if (machineOeePendingRunV1) {
                return;
            }

            const val = String(
                machineOeeJcInputV1.value || ""
            ).trim();

            if (
                !/^\d{6}$/.test(val)
                && !/^\d{10}$/.test(val)
            ) {
                return;
            }

            _jcAutoFetchTimerV1 = window.setTimeout(
                function() {
                    machineOeeFetchJcV1();
                },
                350
            );
        }
    );
}


/*
 * Check machine immediately.
 */
window.setTimeout(
    machineOeeCheckPendingV1,
    100
);


/* MACHINE_OEE_RECEIVE_MATERIAL_V1_END */




/* MACHINE_OEE_START_RUN_V1_START */

const MACHINE_OEE_SHIFT_STORAGE_V1 =
    "jms_machine_oee_shift_v1";


let machineOeeActiveRunV1 =
    null;


/* ---------------------------------------------------------
 * SHIFT - SELECT ONCE
 * --------------------------------------------------------- */

/* MACHINE_OEE_TWO_SHIFT_V21 */

const MACHINE_OEE_SHIFT_TIMES_V11 = {

    "Shift 1": {
        start: "08:00:00",
        end: "19:00:00"
    },

    "Shift 2": {
        start: "19:00:00",
        end: "06:00:00"
    }
};


/* MACHINE_OEE_HMS_INPUT_V18 */

function machineOeeNormalizeHmsV18(
    value
) {

    const raw =
        String(
            value || ""
        ).trim();


    if (!raw) {
        return "";
    }


    const parts =
        raw.split(":");


    if (
        parts.length < 2
        ||
        parts.length > 3
    ) {

        return raw;
    }


    const hours =
        Number(
            parts[0]
        );


    const minutes =
        Number(
            parts[1]
        );


    const seconds =
        parts.length === 3
        ? Number(
            parts[2]
        )
        : 0;


    if (
        !Number.isInteger(hours)
        ||
        !Number.isInteger(minutes)
        ||
        !Number.isInteger(seconds)
        ||
        hours < 0
        ||
        hours > 23
        ||
        minutes < 0
        ||
        minutes > 59
        ||
        seconds < 0
        ||
        seconds > 59
    ) {

        return raw;
    }


    return (
        String(hours).padStart(
            2,
            "0"
        )
        + ":"
        + String(minutes).padStart(
            2,
            "0"
        )
        + ":"
        + String(seconds).padStart(
            2,
            "0"
        )
    );
}


function machineOeeShiftTimeStorageKeyV11(
    shift,
    field
) {

    const safeShift =
        String(
            shift || ""
        )
        .replace(/\s+/g, "_")
        .toLowerCase();


    return (
        "jms_machine_oee_"
        + safeShift
        + "_"
        + field
        + "_v11"
    );
}


function machineOeeShiftDurationMinutesV11(
    startValue,
    endValue
) {

    const parseTime =
        function(value) {

            const parts =
                String(
                    value || ""
                )
                .split(":");


            if (
                parts.length < 2
                ||
                parts.length > 3
            ) {
                return null;
            }


            const hours =
                Number(
                    parts[0]
                );


            const minutes =
                Number(
                    parts[1]
                );


            const seconds =
                parts.length === 3
                ? Number(
                    parts[2]
                )
                : 0;


            if (
                !Number.isInteger(hours)
                ||
                !Number.isInteger(minutes)
                ||
                !Number.isInteger(seconds)
                ||
                hours < 0
                ||
                hours > 23
                ||
                minutes < 0
                ||
                minutes > 59
                ||
                seconds < 0
                ||
                seconds > 59
            ) {
                return null;
            }


            return (
                hours * 60
                +
                minutes
                +
                (
                    seconds
                    / 60
                )
            );
        };


    const start =
        parseTime(
            startValue
        );


    const end =
        parseTime(
            endValue
        );


    if (
        start === null
        ||
        end === null
    ) {
        return null;
    }


    let duration =
        end - start;


    /*
     * Shift 2 crosses midnight:
     * 19:00 -> 06:00 = 660 minutes.
     */
    if (
        duration <= 0
    ) {

        duration +=
            24 * 60;
    }


    return duration;
}


function machineOeeUpdateShiftDurationV11() {

    const startInput =
        document.getElementById(
            "machine-oee-shift-start-v11"
        );


    const endInput =
        document.getElementById(
            "machine-oee-shift-end-v11"
        );


    const view =
        document.getElementById(
            "machine-oee-shift-duration-v11"
        );


    if (
        !startInput
        ||
        !endInput
        ||
        !view
    ) {
        return;
    }


    const duration =
        machineOeeShiftDurationMinutesV11(
            startInput.value,
            endInput.value
        );


    if (duration === null) {

        view.classList.remove(
            "ready"
        );


        view.innerHTML = `

            <i
                class="fa fa-clock-o"
                aria-hidden="true"
            ></i>

            <span>
                Select a shift to load the default time.
            </span>
        `;


        return;
    }


    const hours =
        Math.floor(
            duration / 60
        );


    const minutes =
        duration % 60;


    view.classList.add(
        "ready"
    );


    view.innerHTML = `

        <i
            class="fa fa-clock-o"
            aria-hidden="true"
        ></i>

        <span>
            Planned shift duration:
            ${hours} hr
            ${minutes} min
        </span>
    `;
}


function machineOeeApplyShiftTimesV11(
    shift
) {

    const startInput =
        document.getElementById(
            "machine-oee-shift-start-v11"
        );


    const endInput =
        document.getElementById(
            "machine-oee-shift-end-v11"
        );


    if (
        !startInput
        ||
        !endInput
    ) {
        return;
    }


    const defaults =
        MACHINE_OEE_SHIFT_TIMES_V11[
            shift
        ];


    if (!defaults) {

        startInput.value =
            "";


        endInput.value =
            "";


        startInput.disabled =
            true;


        endInput.disabled =
            true;


        machineOeeUpdateShiftDurationV11();

        return;
    }


    /* MACHINE_OEE_SHIFT_DEFAULT_REFRESH_V22 */

    /*
     * Shift Start/End are editable for the current page only.
     *
     * Never restore an operator-edited value after refresh.
     * Always begin from the official shift defaults.
     */
    startInput.disabled =
        false;


    endInput.disabled =
        false;


    startInput.value =
        machineOeeNormalizeHmsV18(
            defaults.start
        );


    endInput.value =
        machineOeeNormalizeHmsV18(
            defaults.end
        );


    machineOeeUpdateShiftDurationV11();
}


/* SHIFT1_OVERRIDE_FRONTEND_GET_V2 */

async function machineOeeLoadShift1OverrideV2() {

    const select =
        document.getElementById(
            "machine-oee-shift-v1"
        );

    const endInput =
        document.getElementById(
            "machine-oee-shift-end-v11"
        );

    const dateInput =
        document.getElementById(
            "oee-ui-date-v58"
        );

    const context =
        window.NMTG_MACHINE_OEE_CONTEXT
        || {};

    const machineId =
        Number(
            context.machine_id
            || 0
        );

    const shiftName =
        String(
            select?.value
            || ""
        ).trim();

    const entryDate =
        String(
            dateInput?.value
            || ""
        ).trim();


    /*
     * Shift 2 is intentionally untouched.
     */
    if (
        shiftName !== "Shift 1"
    ) {

        // OEE_API_DEDUP_V80_SHIFT2_CAPACITY
        if (
            typeof window
                .machineOeeRefreshShiftCapacityV71
            === "function"
        ) {
            window
                .machineOeeRefreshShiftCapacityV71();
        }

        return;
    }


    if (
        !machineId
        ||
        !entryDate
        ||
        !endInput
    ) {
        return;
    }


    try {

        const params =
            new URLSearchParams({
                machine_id:
                    String(machineId),

                entry_date:
                    entryDate
            });


        const response =
            await fetch(
                "/api/oee-machine/shift-1-override?"
                + params.toString(),
                {
                    method:
                        "GET",

                    credentials:
                        "same-origin",

                    cache:
                        "no-store"
                }
            );


        const data =
            await response.json();


        if (
            !response.ok
            ||
            data.success === false
        ) {
            throw new Error(
                data.error
                || "Unable to load Shift 1 extension."
            );
        }


        /*
         * If no override exists for this machine/date,
         * return Shift 1 to the official 19:00 end.
         */
        const effectiveEnd =
            String(
                data.shift_end_override
                || MACHINE_OEE_SHIFT_TIMES_V11[
                    "Shift 1"
                ].end
            ).trim();


        /*
         * Guard against an async response arriving after
         * the operator already switched to Shift 2.
         */
        if (
            String(
                select?.value
                || ""
            ).trim()
            !== "Shift 1"
        ) {
            return;
        }


        endInput.value =
            machineOeeNormalizeHmsV18(
                effectiveEnd
            );


        machineOeeUpdateShiftDurationV11();


        /*
         * Existing capacity API already reads the visible
         * Shift Start / Shift End inputs.
         */
        if (
            typeof window
                .machineOeeRefreshShiftCapacityV71
            === "function"
        ) {

            window
                .machineOeeRefreshShiftCapacityV71();
        }

    } catch (error) {

        console.error(
            "Shift 1 override load failed:",
            error
        );
    }
}


window.machineOeeLoadShift1OverrideV2 =
    machineOeeLoadShift1OverrideV2;


/*
 * Changing the OEE date must reload that day's override.
 */
document.addEventListener(
    "change",
    function(event) {

        if (
            String(
                event.target?.id
                || ""
            )
            !== "oee-ui-date-v58"
        ) {
            return;
        }


        window.setTimeout(
            machineOeeLoadShift1OverrideV2,
            50
        );
    },
    true
);


/* SHIFT1_OVERRIDE_FRONTEND_POST_V4 */

async function machineOeePersistShift1OverrideV4() {

    const select =
        document.getElementById(
            "machine-oee-shift-v1"
        );

    const endInput =
        document.getElementById(
            "machine-oee-shift-end-v11"
        );

    const dateInput =
        document.getElementById(
            "oee-ui-date-v58"
        );

    const fallbackDateInput =
        document.getElementById(
            "oee-loss-entry-date-v16"
        );

    const context =
        window.NMTG_MACHINE_OEE_CONTEXT
        || {};

    const machineId =
        Number(
            context.machine_id
            || 0
        );

    const shiftName =
        String(
            select?.value
            || ""
        ).trim();

    const entryDate =
        String(
            dateInput?.value
            ||
            fallbackDateInput?.value
            ||
            ""
        ).trim();

    const rawEnd =
        String(
            endInput?.value
            || ""
        ).trim();


    if (
        shiftName !== "Shift 1"
    ) {
        return;
    }


    if (
        !machineId
        ||
        !entryDate
        ||
        !rawEnd
    ) {
        return;
    }


    const normalizedEnd =
        machineOeeNormalizeHmsV18(
            rawEnd
        );


    const parts =
        String(
            normalizedEnd
            || ""
        )
        .split(":")
        .map(Number);


    if (
        parts.length !== 3
        ||
        parts.some(
            function(value) {
                return !Number.isFinite(value);
            }
        )
    ) {
        throw new Error(
            "Invalid Shift 1 End Time."
        );
    }


    const totalSeconds =
        parts[0] * 3600
        +
        parts[1] * 60
        +
        parts[2];


    if (
        totalSeconds
        <
        19 * 3600
    ) {
        throw new Error(
            "Shift 1 End Time cannot be earlier than 19:00."
        );
    }


    const response =
        await fetch(
            "/api/oee-machine/shift-1-override",
            {
                method:
                    "POST",

                headers: {
                    "Content-Type":
                        "application/json"
                },

                credentials:
                    "same-origin",

                body:
                    JSON.stringify({
                        machine_id:
                            machineId,

                        entry_date:
                            entryDate,

                        shift_end_override:
                            normalizedEnd
                    })
            }
        );


    const data =
        await response.json();


    if (
        !response.ok
        ||
        data.success === false
    ) {
        throw new Error(
            data.error
            ||
            "Unable to save Shift 1 End Time."
        );
    }


    endInput.value =
        normalizedEnd;


    machineOeeUpdateShiftDurationV11();


    if (
        typeof window
            .machineOeeRefreshShiftCapacityV71
        === "function"
    ) {
        await window
            .machineOeeRefreshShiftCapacityV71();
    }


    const displayTime =
        normalizedEnd.slice(
            0,
            5
        );


    const message =
        totalSeconds === 19 * 3600
        ?
        "Shift 1 extension cleared. End Time restored to 19:00."
        :
        "Shift 1 End Time updated to "
        + displayTime
        + ".";


    if (
        typeof showToast
        === "function"
    ) {

        showToast(
            message,
            "success"
        );

    } else if (
        typeof ERP !== "undefined"
        &&
        typeof ERP.toast
        === "function"
    ) {

        ERP.toast(
            message,
            "success"
        );
    }


    return data;
}


window.machineOeePersistShift1OverrideV4 =
    machineOeePersistShift1OverrideV4;


function machineOeeSaveShiftTimeV11(
    field
) {

    const select =
        document.getElementById(
            "machine-oee-shift-v1"
        );


    const input =
        document.getElementById(
            field === "start"
                ? "machine-oee-shift-start-v11"
                : "machine-oee-shift-end-v11"
        );


    if (
        !select
        ||
        !input
    ) {
        return;
    }


    const shift =
        String(
            select.value || ""
        ).trim();


    if (
        !shift
        ||
        !input.value
    ) {
        return;
    }


    const normalizedValue =
        machineOeeNormalizeHmsV18(
            input.value
        );


    if (normalizedValue) {

        input.value =
            normalizedValue;
    }


    /*
     * V22:
     * Start Time remains page-local.
     *
     * SHIFT1_OVERRIDE_FRONTEND_POST_V4:
     * Shift 1 End Time persists per machine/date.
     */
    machineOeeUpdateShiftDurationV11();


    if (
        field === "end"
        &&
        shift === "Shift 1"
    ) {

        machineOeePersistShift1OverrideV4()
            .catch(
                async function(error) {

                    if (
                        typeof showToast
                        === "function"
                    ) {

                        showToast(
                            error?.message
                            ||
                            "Unable to save Shift 1 End Time.",
                            "error"
                        );

                    } else if (
                        typeof ERP !== "undefined"
                        &&
                        typeof ERP.toast
                        === "function"
                    ) {

                        ERP.toast(
                            error?.message
                            ||
                            "Unable to save Shift 1 End Time.",
                            "error"
                        );
                    }


                    try {

                        await machineOeeLoadShift1OverrideV2();

                    } catch (_) {
                    }
                }
            );
    }
}


function machineOeeInitShiftV1() {

    const select =
        document.getElementById(
            "machine-oee-shift-v1"
        );


    const startInput =
        document.getElementById(
            "machine-oee-shift-start-v11"
        );


    const endInput =
        document.getElementById(
            "machine-oee-shift-end-v11"
        );


    if (!select) {
        return;
    }


    /*
     * Remove stale custom shift times saved by older versions.
     * The selected Shift itself may still remain remembered.
     */
    for (
        const shiftName
        of [
            "Shift 1",
            "Shift 2"
        ]
    ) {

        sessionStorage.removeItem(
            machineOeeShiftTimeStorageKeyV11(
                shiftName,
                "start"
            )
        );


        sessionStorage.removeItem(
            machineOeeShiftTimeStorageKeyV11(
                shiftName,
                "end"
            )
        );
    }


    /*
     * AUTO_SHIFT_BY_CURRENT_TIME_V2
     *
     * Shift 1 = 08:00 to 19:00
     * Shift 2 = 19:00 to 06:00
     *
     * Only the Shift dropdown default is selected here.
     * Existing used time, remaining time and capacity
     * calculations remain unchanged.
     */

    const now =
        new Date();


    const currentMinutes =
        (
            now.getHours() * 60
        )
        +
        now.getMinutes();


    let automaticShift =
        "";


    if (
        currentMinutes >= (8 * 60)
        &&
        currentMinutes < (19 * 60)
    ) {

        automaticShift =
            "Shift 1";

    }
    else if (
        currentMinutes >= (19 * 60)
        ||
        currentMinutes < (6 * 60)
    ) {

        automaticShift =
            "Shift 2";

    }


    /*
     * OEE_START_SHIFT_RESTORE_V1
     * Restore the operator-selected shift after Start.
     */
    try {
        const rawStart = sessionStorage.getItem(
            "nmtg_oee_start_date_once_v1"
        );

        if (rawStart) {
            const savedStart = JSON.parse(rawStart);

            const currentMachine = String(
                (window.NMTG_MACHINE_OEE_CONTEXT || {}).machine_id || ""
            );

            const savedMachine = String(
                savedStart.machine_id || ""
            );

            const savedShift = String(
                savedStart.shift_name || ""
            ).trim();

            if (
                currentMachine === savedMachine &&
                (
                    savedShift === "Shift 1" ||
                    savedShift === "Shift 2"
                )
            ) {
                automaticShift = savedShift;
            }
        }
    } catch (_) {}

    select.value =
        automaticShift;


    if (automaticShift) {

        sessionStorage.setItem(
            MACHINE_OEE_SHIFT_STORAGE_V1,
            automaticShift
        );

    }
    else {

        sessionStorage.removeItem(
            MACHINE_OEE_SHIFT_STORAGE_V1
        );

    }

    machineOeeApplyShiftTimesV11(
        String(
            select.value || ""
        ).trim()
    );


    window.setTimeout(
        machineOeeLoadShift1OverrideV2,
        50
    );


    select.addEventListener(
        "change",
        function() {

            const value =
                String(
                    select.value || ""
                ).trim();


            if (value) {

                sessionStorage.setItem(
                    MACHINE_OEE_SHIFT_STORAGE_V1,
                    value
                );

            } else {

                sessionStorage.removeItem(
                    MACHINE_OEE_SHIFT_STORAGE_V1
                );
            }


            machineOeeApplyShiftTimesV11(
                value
            );


            window.setTimeout(
                machineOeeLoadShift1OverrideV2,
                50
            );


            if (typeof window.machineOeeEnsureSessionV1 === "function") {
                window.machineOeeEnsureSessionV1();
            }
        }
    );


    if (startInput) {

        startInput.addEventListener(
            "change",
            function() {

                machineOeeSaveShiftTimeV11(
                    "start"
                );
            }
        );
    }


    if (endInput) {

        endInput.addEventListener(
            "change",
            function() {

                machineOeeSaveShiftTimeV11(
                    "end"
                );
            }
        );
    }
}


/*
 * Future-safe helper.
 *
 * This does not change the current backend/session logic.
 * It only exposes the operator-selected timing values.
 */
window.machineOeeGetShiftTimingV11 =
    function() {

        const shift =
            String(
                document.getElementById(
                    "machine-oee-shift-v1"
                )?.value
                || ""
            ).trim();


        const start =
            String(
                document.getElementById(
                    "machine-oee-shift-start-v11"
                )?.value
                || ""
            ).trim();


        const end =
            String(
                document.getElementById(
                    "machine-oee-shift-end-v11"
                )?.value
                || ""
            ).trim();


        return {
            shift_name: shift,
            start_time: start,
            end_time: end,
            planned_minutes:
                machineOeeShiftDurationMinutesV11(
                    start,
                    end
                )
        };
    };


/* ---------------------------------------------------------
 * RENDER CURRENT RUN
 * --------------------------------------------------------- */

function machineOeeRenderRunningRunV1(
    run
) {

    const resultHost =
        document.getElementById(
            "machine-oee-jc-result-v1"
        );


    if (
        !resultHost
        ||
        !run
        ||
        !Number(
            run.run_id
            || 0
        )
    ) {
        return;
    }


    machineOeeActiveRunV1 =
        run;


    machineOeePendingRunV1 =
        run;


    machineOeeSetSearchEnabledV1(
        false
    );


    resultHost.innerHTML = `

        <div class="machine-running-v1">

            <div class="machine-running-head-v1">

                <strong>
                    Current Machine Job
                </strong>
            </div>


            <div class="jc-state-grid-v1">


                <div class="jc-info-v1">

                    <span>
                        Job Card
                    </span>

                    <strong>
                        ${machineOeeEscapeV1(
                            run.job_card_no
                            || "-"
                        )}
                    </strong>

                </div>


                <div class="jc-info-v1">

                    <span>
                        Process
                    </span>

                    <strong>
                        ${machineOeeEscapeV1(
                            run.process_name
                            || "-"
                        )}
                    </strong>

                </div>


                <div class="jc-info-v1">

                    <span>
                        Machine
                    </span>

                    <strong>
                        ${machineOeeEscapeV1(
                            run.machine_no
                            || window
                                .NMTG_MACHINE_OEE_CONTEXT
                                ?.machine_no
                            || "-"
                        )}
                    </strong>

                </div>


                <div class="jc-info-v1">

                    <span>
                        Shift
                    </span>

                    <strong>
                        ${machineOeeEscapeV1(
                            run.shift_name
                            || "-"
                        )}
                    </strong>

                </div>


                <div class="jc-info-v1">

                    <span>
                        Started
                    </span>

                    <strong>
                        ${machineOeeEscapeV1(
                            run.started_at
                            || "-"
                        )}
                    </strong>

                </div>


                <div class="jc-info-v1">

                    <span>
                        Operator
                    </span>

                    <strong>
                        ${machineOeeEscapeV1(
                            run.operator_name
                            || "-"
                        )}
                    </strong>

                </div>


            </div>


            <div
                class="helper"
                style="margin-top:10px;"
            >

                Start time was captured automatically
                by the server.

            </div>


            <div style="margin-top:12px;text-align:right;">

                <button
                    id="oee-void-run-btn-v1"
                    type="button"
                    data-run-id="${
                        machineOeeEscapeV1(
                            String(run.run_id || "")
                        )
                    }"
                    style="
                        background:none;
                        border:none;
                        color:#ef4444;
                        font-size:12px;
                        cursor:pointer;
                        text-decoration:underline;
                        padding:0;
                    "
                >
                    <i
                        class="fa fa-times-circle"
                        aria-hidden="true"
                    ></i>
                    <span>
                        Cancel Wrong JC
                    </span>
                </button>

            </div>

        </div>
    `;


    /* Wire the void button immediately after innerHTML is set */
    const _voidBtn =
        document.getElementById(
            "oee-void-run-btn-v1"
        );


    if (_voidBtn) {

        _voidBtn.addEventListener(
            "click",
            async function() {

                const runId =
                    _voidBtn.dataset.runId;


                if (!runId) {
                    return;
                }


                _voidBtn.disabled = true;

                _voidBtn.textContent =
                    "Cancelling...";


                try {

                    const resp =
                        await fetch(
                            "/api/oee-machine/run/"
                            + encodeURIComponent(runId)
                            + "/void",
                            {
                                method: "POST",
                                headers: {
                                    "Content-Type":
                                        "application/json"
                                }
                            }
                        );


                    const data =
                        await resp.json();


                    if (
                        !resp.ok
                        || data.success === false
                    ) {

                        throw new Error(
                            data.error
                            || "Unable to cancel entry."
                        );
                    }


                    /* Reset all run state */
                    machineOeePendingRunV1  = null;
                    machineOeeActiveRunV1   = null;
                    machineOeeCurrentFetchedJcV1 = null;


                    /* Re-enable JC search */
                    machineOeeSetSearchEnabledV1(
                        true
                    );


                    /* Clear the JC input */
                    const _inp =
                        document.getElementById(
                            "machine-oee-jc-input"
                        );

                    if (_inp) {
                        _inp.value = "";
                        _inp.focus();
                    }


                    /* Clear result area */
                    const _host =
                        document.getElementById(
                            "machine-oee-jc-result-v1"
                        );

                    if (_host) {
                        _host.innerHTML = "";
                    }


                } catch (err) {

                    _voidBtn.disabled = false;

                    _voidBtn.textContent =
                        "Cancel Wrong JC";


                    ERP.toast(
                        err.message
                        || "Cancel failed.",
                        "error"
                    );
                }
            }
        );
    }
}


/* ---------------------------------------------------------
 * START JC
 * --------------------------------------------------------- */

async function machineOeeStartRunV1() {

    const card =
        machineOeeCurrentFetchedJcV1;


    const context =
        window.NMTG_MACHINE_OEE_CONTEXT;


    const shiftSelect =
        document.getElementById(
            "machine-oee-shift-v1"
        );


    const resultHost =
        document.getElementById(
            "machine-oee-jc-result-v1"
        );


    if (
        !card
        ||
        !context
    ) {

        return;
    }


    const shiftName =
        String(
            shiftSelect?.value
            || ""
        ).trim();


    if (!shiftName) {

        ERP.toast("Please select Shift first.", "warn");

        shiftSelect?.focus();

        return;
    }


    /*
     * Shared Zone login must identify
     * the actual person before starting.
     */
    if (
        (context.is_zone_login || window.NMTG_OEE_ADMIN_ENTRY_V3 === true)
        &&
        !machineOeeActualOperatorIdV1()
    ) {

        ERP.toast("Please select Operator.", "warn");


        document.getElementById(
            "machine-oee-operator-search-v130"
        )?.focus();


        return;
    }


    sessionStorage.setItem(
        MACHINE_OEE_SHIFT_STORAGE_V1,
        shiftName
    );


    /*
     * OEE_START_KEEP_CARD_V1
     *
     * The ready card used to be replaced by a "Starting..."
     * message before the request went out, so a refused start
     * left the operator with no Start button and no way back
     * except re-fetching the job card.
     *
     * It is now an overlay appended to the card and removed on
     * refusal, which keeps the live DOM and its bound handlers.
     */
    (function () {

        var old =
            document.getElementById(
                "oee-start-overlay-v1"
            );

        if (old) {
            old.remove();
        }


        var ov = document.createElement("div");

        ov.id = "oee-start-overlay-v1";
        ov.className = "upcoming";


        var strong = document.createElement("strong");
        strong.textContent = "Starting Job Card...";


        var span = document.createElement("span");

        span.textContent =
            String(card.job_card_no || "")
            + " on "
            + String(context.machine_no || "");


        ov.appendChild(strong);
        ov.appendChild(span);

        resultHost.appendChild(ov);
    })();


    try {

        const response =
            await fetch(
                "/api/oee-machine/start-run",
                {
                    method:"POST",

                    headers:{
                        "Content-Type":
                            "application/json"
                    },

                    body:JSON.stringify({

                        machine_id:
                            context.machine_id,

                        job_card_no:
                            card.job_card_no,

                        item_name:
                            card.item_name
                            || "",

                        // SPLIT_QTY_START_PAYLOAD_V1
                        process_name:
                            card.current_process
                            || card.wip_status
                            || "",

                        // OEE_RUN_SELECTED_STAGE_V1
                        process_name:
                            (
                                window.machineOeeSelectedRunProcessV1
                                ?
                                window.machineOeeSelectedRunProcessV1()
                                :
                                ""
                            )
                            || card.current_process
                            || card.wip_status
                            || "",

            // COMBINED_SETUP_START_PAYLOAD_V1_SEND
            combined_processes:
                (
                    window.machineOeeCombinedSetupDraftV1Payload
                    ?
                    window.machineOeeCombinedSetupDraftV1Payload()
                    :
                    null
                ),

            // OEE_PROCESS_CHANGE_V1_SEND
            process_changes:
                (
                    typeof machineOeeProcessChangeSelectionsV1
                    === "function"
                    ?
                    machineOeeProcessChangeSelectionsV1()
                    :
                    null
                ),


                        // OEE_ENTRY_BACKDATE_V1_SEND
                        entry_date:
                            String(
                                document.getElementById(
                                    "oee-ui-date-v58"
                                )?.value
                                || ""
                            ).trim(),

                        shift_name:
                            shiftName,

                        operator_master_id:
                            machineOeeActualOperatorIdV1()
                    })
                }
            );


        const data =
            (
                typeof machineOeeReadApiResponseV2
                === "function"
            )
            ?
            await machineOeeReadApiResponseV2(
                response,
                "Start Job"
            )
            :
            await response.json();


        if (
            !response.ok
            ||
            data.success === false
        ) {

            var ovFail =
                document.getElementById(
                    "oee-start-overlay-v1"
                );

            if (ovFail) {
                ovFail.remove();
            }

            throw new Error(
                data.error
                || "Unable to start Job Card."
            );
        }


        const startedRun =
            data.run
            || null;


        const startedRunId =
            Number(
                startedRun?.run_id
                || 0
            );


        if (startedRunId <= 0) {

            throw new Error(
                "Start Job returned no persisted Machine Run ID."
            );
        }


        /*
         * MACHINE_OEE_START_PERSISTENCE_GUARD_V37
         *
         * Confirm through the normal pending-run API before
         * exposing RUNNING / Production UI. This makes the
         * browser state follow persisted database state.
         */
        const verifyResponse =
            await fetch(
                "/api/oee-machine/pending/"
                +
                encodeURIComponent(
                    context.machine_id
                ),
                {
                    cache: "no-store"
                }
            );


        const verifyData =
            (
                typeof machineOeeReadApiResponseV2
                === "function"
            )
            ?
            await machineOeeReadApiResponseV2(
                verifyResponse,
                "Start Job persistence check"
            )
            :
            await verifyResponse.json();


        const persistedRun =
            verifyData?.pending_run
            || null;


        if (
            !verifyResponse.ok
            ||
            verifyData?.success === false
            ||
            verifyData?.has_pending_run !== true
            ||
            Number(
                persistedRun?.run_id
                || 0
            ) !== startedRunId
            ||
            String(
                persistedRun?.job_card_no
                || ""
            ).trim()
            !==
            String(
                startedRun?.job_card_no
                || card.job_card_no
                || ""
            ).trim()
        ) {

            throw new Error(
                "Start Job was not confirmed in the database. "
                +
                "Refresh the page before retrying."
            );
        }


        machineOeeCurrentFetchedJcV1 =
            null;


        machineOeePendingRunV1 =
            persistedRun;


        machineOeeRenderRunningRunV1(
            persistedRun
        );


        return persistedRun;


    } catch (error) {

        machineOeeActiveRunV1 =
            null;


        machineOeePendingRunV1 =
            null;


        ERP.toast(
            error.message
            || "Unable to start Job Card.",
            "error"
        );
    }
}


/* ---------------------------------------------------------
 * CHANGE READY BUTTON INTO REAL START BUTTON
 * --------------------------------------------------------- */

const machineOeeFetchJcBaseStartV1 =
    machineOeeFetchJcV1;


machineOeeFetchJcV1 =
    async function machineOeeFetchJcStartEnhancedV1() {

        await machineOeeFetchJcBaseStartV1();


        const card =
            machineOeeCurrentFetchedJcV1;


        if (!card) {
            return;
        }


        const resultHost =
            document.getElementById(
                "machine-oee-jc-result-v1"
            );


        if (!resultHost) {
            return;
        }


        const oldReadyButton =
            resultHost.querySelector(
                ".jc-ready-btn-v1"
            );


        if (!oldReadyButton) {
            return;
        }


        const context =
            window.NMTG_MACHINE_OEE_CONTEXT;


        oldReadyButton.disabled =
            false;


        oldReadyButton.className =
            "machine-start-btn-v1";


        oldReadyButton.textContent =
            `Start on ${
                context?.machine_no
                || "Machine"
            }`;


        oldReadyButton.onclick =
            machineOeeStartRunV1;
    };


/*
 * Initialise shift.
 */
machineOeeInitShiftV1();


/* MACHINE_OEE_ENSURE_SESSION_V1 */
async function machineOeeEnsureSessionV1() {
    try {
        var ctx = window.NMTG_MACHINE_OEE_CONTEXT || {};
        var machineId = Number(ctx.machine_id || 0);
        var shiftEl = document.getElementById("machine-oee-shift-v1");
        var shiftName = String((shiftEl && shiftEl.value) || "").trim();
        if (machineId <= 0 || !shiftName) { return; }
        await fetch("/api/oee-machine/workspace", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ machine_id: machineId, shift_name: shiftName })
        });
    } catch (_) {}
}

window.machineOeeEnsureSessionV1 = machineOeeEnsureSessionV1;

/* create today session before KPI ticker fires */
window.setTimeout(machineOeeEnsureSessionV1, 500);


/* MACHINE_OEE_START_RUN_V1_END */




/* MACHINE_OEE_PRODUCTION_ENTRY_V1_START */


/* ---------------------------------------------------------
 * SHOW PRODUCTION ENTRY FOR ACTIVE MACHINE RUN
 * --------------------------------------------------------- */

function machineOeeRenderProductionEntryV1(
    run
) {

    const host =
        document.getElementById(
            "machine-oee-jc-result-v1"
        );


    if (
        !host
        ||
        !run
    ) {
        return;
    }


    machineOeeActiveRunV1 =
        run;


    /*
     * MACHINE_OEE_JMS_UI_CONSISTENCY_V33
     *
     * The production element is a hidden source only.
     * Direct Entry V3 moves its controls into the visible
     * styled OEE workspace.
     *
     * If that workspace already owns the live controls,
     * keep those controls and do not create duplicate IDs.
     */
    const operatorActionV33 =
        document.getElementById(
            "machine-oee-smart-action-v1"
        );


    if (operatorActionV33) {

        operatorActionV33.style.display =
            "none";
    }


    const directWorkspaceV33 =
        document.getElementById(
            "machine-oee-direct-entry-v3"
        );


    const liveOkInputV33 =
        document.getElementById(
            "machine-oee-ok-qty-v1"
        );


    if (
        directWorkspaceV33
        &&
        liveOkInputV33
        &&
        directWorkspaceV33.contains(
            liveOkInputV33
        )
    ) {

        return;
    }


    const existing =
        document.getElementById(
            "machine-oee-production-entry-v1"
        );


    if (existing) {
        existing.remove();
    }


    /*
     * SOURCE_INPUTS_ONLY_V6
     *
     * These are the real working controls.
     * Direct Entry V3 moves them into the visible OEE panel.
     *
     * No old Production card is rendered.
     */
    const source =
        document.createElement(
            "div"
        );


    source.id =
        "machine-oee-production-entry-v1";


    source.style.display =
        "none";


    source.innerHTML = `

        <input
            id="machine-oee-ok-qty-v1"
            type="number"
            min="0"
            step="1"
            value="${Number(
                run.ok_qty || 0
            )}"
        >


        <input
            id="machine-oee-rejected-qty-v1"
            type="number"
            min="0"
            step="1"
            value="${Number(
                run.rejected_qty || 0
            )}"
        >


        <input
            id="machine-oee-hold-qty-v1"
            type="number"
            min="0"
            step="1"
            value="${Number(
                run.hold_qty || 0
            )}"
        >


        <input
            id="machine-oee-cycle-min-v1"
            type="number"
            min="0"
            step="1"
            value="${Number(
                run.cycle_minutes || 0
            )}"
        >


        <input
            id="machine-oee-cycle-sec-v1"
            type="number"
            min="0"
            max="59"
            step="1"
            value="${Number(
                run.cycle_seconds || 0
            )}"
        >


        <input
            id="machine-oee-load-min-v1"
            type="number"
            min="0"
            step="1"
            value="${Number(
                run.load_unload_minutes || 0
            )}"
        >


        <input
            id="machine-oee-load-sec-v1"
            type="number"
            min="0"
            max="59"
            step="1"
            value="${Number(
                run.load_unload_seconds || 0
            )}"
        >
    `;


    host.appendChild(
        source
    );
}


/* ---------------------------------------------------------
 * SAVE PRODUCTION
 * --------------------------------------------------------- */

async function machineOeeSaveProductionV1() {

    const run =
        machineOeeActiveRunV1;


    if (
        !run
        ||
        !run.run_id
    ) {
        return;
    }


    function value(id) {

        const element =
            document.getElementById(id);


        return Number(
            element?.value || 0
        );
    }


    const payload = {

        ok_qty:
            value(
                "machine-oee-ok-qty-v1"
            ),

        rejected_qty:
            value(
                "machine-oee-rejected-qty-v1"
            ),

        hold_qty:
            value(
                "machine-oee-hold-qty-v1"
            ),

        cycle_minutes:
            value(
                "machine-oee-cycle-min-v1"
            ),

        cycle_seconds:
            value(
                "machine-oee-cycle-sec-v1"
            ),

        load_unload_minutes:
            value(
                "machine-oee-load-min-v1"
            ),

        load_unload_seconds:
            value(
                "machine-oee-load-sec-v1"
            )
    };


    const feedback =
        document.getElementById(
            "machine-oee-production-feedback-v1"
        );


    if (feedback) {

        feedback.textContent =
            "Saving...";
    }


    try {

        const response =
            await fetch(
                `/api/oee-machine/run/${run.run_id}/production`,
                {
                    method:"POST",

                    headers:{
                        "Content-Type":
                            "application/json"
                    },

                    body:
                        JSON.stringify(
                            payload
                        )
                }
            );


        const data =
            await response.json();


        if (
            !response.ok
            ||
            data.success === false
        ) {

            throw new Error(
                data.error
                || "Unable to save production."
            );
        }


        Object.assign(
            machineOeeActiveRunV1,
            payload
        );


        if (feedback) {

            feedback.innerHTML = `

                <i
                    class="fa fa-check-circle"
                    aria-hidden="true"
                ></i>

                Progress saved
            `;
        }


        window.setTimeout(
            function() {

                if (feedback) {
                    feedback.textContent = "";
                }

            },
            1800
        );


    } catch (error) {

        ERP.toast(
            error.message
            || "Save failed.",
            "error"
        );
    }
}


/* ---------------------------------------------------------
 * ENHANCE NEWLY STARTED RUN
 * --------------------------------------------------------- */

const machineOeeRenderRunningRunBaseProdV1 =
    machineOeeRenderRunningRunV1;


machineOeeRenderRunningRunV1 =
    function machineOeeRenderRunningWithProductionV1(
        run
    ) {

        machineOeeRenderRunningRunBaseProdV1(
            run
        );


        machineOeeRenderProductionEntryV1(
            run
        );
    };


/* ---------------------------------------------------------
 * ENHANCE PAGE-LOAD PENDING RUN
 *
 * Existing pending check already gives us the run.
 * After it completes, render the same Production Entry.
 * --------------------------------------------------------- */

const machineOeeCheckPendingBaseProdV1 =
    machineOeeCheckPendingV1;


machineOeeCheckPendingV1 =
    async function machineOeeCheckPendingProductionV1() {

        await machineOeeCheckPendingBaseProdV1();


        if (
            machineOeePendingRunV1
        ) {

            machineOeeActiveRunV1 =
                machineOeePendingRunV1;


            machineOeeRenderProductionEntryV1(
                machineOeePendingRunV1
            );
        }
    };


/* MACHINE_OEE_PRODUCTION_ENTRY_V1_END */




/* MACHINE_OEE_LOSS_ENTRY_V1_START */

/*
 * LEGACY_LOSS_UI_REMOVED_V6
 *
 * Old dropdown-based:
 *   Loss Reason + Minutes + Add Loss
 *
 * has been removed.
 *
 * Direct Entry V3 owns A1-A27 entry.
 */

let machineOeeLossMasterV1 =
    null;


async function machineOeeLoadLossMasterV1() {

    if (
        machineOeeLossMasterV1
    ) {

        return machineOeeLossMasterV1;
    }


    const response =
        await fetch(
            "/api/oee-machine/loss-master",
            {
                cache: "default"
            }
        );


    const data =
        await response.json();


    if (
        !response.ok
        ||
        data.success === false
    ) {

        throw new Error(
            data.error
            || "Unable to load OEE losses."
        );
    }


    machineOeeLossMasterV1 =
        data.losses || [];


    return machineOeeLossMasterV1;
}


/*
 * Compatibility only.
 * No old Loss card is rendered.
 */
async function machineOeeRenderLossEntryV1(
    run
) {

    if (
        run
        &&
        run.run_id
    ) {

        machineOeeActiveRunV1 =
            run;
    }


    const old =
        document.getElementById(
            "machine-oee-loss-entry-v1"
        );


    if (old) {
        old.remove();
    }
}


async function machineOeeRefreshLossListV1() {
    return;
}


async function machineOeeAddLossV1() {
    return;
}


async function machineOeeRemoveLossV1(
    eventId
) {

    /*
     * Legacy compatibility only.
     *
     * Direct Entry V3 saves A1-A27 through its own
     * directSaveLossesV3() implementation.
     */
    return;
}


async function machineOeeDeleteLossV1(
    eventId
) {

    return machineOeeRemoveLossV1(
        eventId
    );
}


/* MACHINE_OEE_LOSS_ENTRY_V1_END */




/* MACHINE_OEE_RESUME_RUNNING_UI_V1_START */


/*
 * When page loads with an already RUNNING machine JC,
 * the earlier pending-check timer shows the pending card.
 *
 * This second-stage resume opens the actual Production Entry
 * and Loss Entry for that same run.
 */
async function machineOeeResumeRunningUiV1() {

    let attempts = 0;


    const timer = window.setInterval(
        function() {

            attempts += 1;


            const run =
                machineOeePendingRunV1;


            if (
                run
                &&
                run.run_id
            ) {

                window.clearInterval(
                    timer
                );


                machineOeeActiveRunV1 =
                    run;


                /*
                 * Existing production renderer is already
                 * enhanced by the Loss Entry module,
                 * so this restores BOTH:
                 *
                 *   Production Entry
                 *   Machine Loss Entry
                 */
                if (
                    typeof machineOeeRenderProductionEntryV1
                    === "function"
                ) {

                    machineOeeRenderProductionEntryV1(
                        run
                    );
                }


                /*
                 * Machine is not READY while a JC is running.
                 */
                const statusElements =
                    document.querySelectorAll(
                        ".status-open"
                    );


                statusElements.forEach(
                    function(element) {

                        element.textContent =
                            String(
                                run.run_status
                                || "RUNNING"
                            ).toUpperCase();

                        element.style.color =
                            "#2563eb";
                    }
                );


                return;
            }


            /*
             * Stop trying after ~3 seconds.
             */
            if (attempts >= 30) {

                window.clearInterval(
                    timer
                );
            }

        },
        100
    );
}


/*
 * Run after all existing page scripts have initialized.
 */
window.setTimeout(
    machineOeeResumeRunningUiV1,
    150
);


/* MACHINE_OEE_RESUME_RUNNING_UI_V1_END */




/* MACHINE_OEE_LIVE_PANEL_V1_START */


function machineOeePctV1(
    value
) {

    const number =
        Number(value);


    if (!Number.isFinite(number)) {
        return "-";
    }


    /*
     * Do not cap percentages.
     * Detailed Excel block does not cap AR/PR/OEE.
     */
    return (
        number * 100
    ).toFixed(2) + "%";
}


function machineOeeNumV1(
    value,
    digits = 2
) {

    const number =
        Number(value);


    if (!Number.isFinite(number)) {
        return "-";
    }


    return number.toFixed(
        digits
    );
}


/* ---------------------------------------------------------
 * LOAD MACHINE SESSION CALCULATION
 * --------------------------------------------------------- */

async function machineOeeRefreshLiveCalcV1() {

    const run =
        machineOeeActiveRunV1
        || machineOeePendingRunV1;


    const host =
        document.getElementById(
            "machine-live-oee-host-v1"
        );


    if (!host) {
        return;
    }


    if (
        !run
        ||
        !run.session_id
    ) {

        host.innerHTML = `

            <section
                class="machine-live-oee-v1"
            >

                <div
                    class="machine-live-head-v1"
                >

                    <strong>
                        Live Machine OEE
                    </strong>

                </div>


                <div
                    class="machine-live-three-v25"
                >

                    <div
                        class="machine-live-kpi-v25"
                    >

                        <span>
                            Plan vs Actual
                        </span>

                        <strong>
                            -
                        </strong>

                    </div>


                    <div
                        class="machine-live-kpi-v25"
                    >

                        <span>
                            PR
                        </span>

                        <strong>
                            -
                        </strong>

                    </div>


                    <div
                        class="
                            machine-live-kpi-v25
                            primary
                        "
                    >

                        <span>
                            OEE
                        </span>

                        <strong>
                            -
                        </strong>

                    </div>

                </div>

            </section>
        `;


        return;
    }


    try {

        const response =
            await fetch(
                "/api/oee-machine/session/"
                +
                encodeURIComponent(
                    run.session_id
                )
                +
                "/live-oee",
                {
                    cache:
                        "no-store"
                }
            );


        const data =
            await response.json();


        if (
            !response.ok
            ||
            data.success === false
        ) {

            throw new Error(
                data.error
                ||
                "Unable to calculate Machine OEE."
            );
        }


        if (
            data.calculation_ready
            === false
        ) {

            throw new Error(
                data.message
                ||
                "Formula profile is not confirmed."
            );
        }


        host.innerHTML = `

            <section
                class="machine-live-oee-v1"
            >

                <div
                    class="machine-live-head-v1"
                >

                    <strong>
                        Live Machine OEE
                    </strong>

                </div>


                <div
                    class="machine-live-three-v25"
                >

                    <div
                        class="machine-live-kpi-v25"
                    >

                        <span>
                            Plan vs Actual
                        </span>

                        <strong>
                            ${machineOeePctV1(
                                data.plan_vs_actual
                            )}
                        </strong>

                    </div>


                    <div
                        class="machine-live-kpi-v25"
                    >

                        <span>
                            PR
                        </span>

                        <strong>
                            ${machineOeePctV1(
                                data.pr_ratio
                            )}
                        </strong>

                    </div>


                    <div
                        class="
                            machine-live-kpi-v25
                            primary
                        "
                    >

                        <span>
                            OEE
                        </span>

                        <strong>
                            ${machineOeePctV1(
                                data.oee_ratio
                            )}
                        </strong>

                    </div>

                </div>

            </section>
        `;


    } catch (error) {

        ERP.toast(
            error.message
            || "Unable to calculate Machine OEE.",
            "error"
        );
    }
}


/* ---------------------------------------------------------
 * REFRESH AFTER PRODUCTION SAVE
 * --------------------------------------------------------- */

const machineOeeSaveProductionBaseCalcV1 =
    machineOeeSaveProductionV1;


machineOeeSaveProductionV1 =
    async function machineOeeSaveProductionCalcV1() {

        await machineOeeSaveProductionBaseCalcV1();

        await machineOeeRefreshLiveCalcV1();
    };


/* ---------------------------------------------------------
 * REFRESH AFTER LOSS ADD
 * --------------------------------------------------------- */

const machineOeeAddLossBaseCalcV1 =
    machineOeeAddLossV1;


machineOeeAddLossV1 =
    async function machineOeeAddLossCalcV1() {

        await machineOeeAddLossBaseCalcV1();

        await machineOeeRefreshLiveCalcV1();
    };


/* ---------------------------------------------------------
 * REFRESH AFTER LOSS REMOVE
 * --------------------------------------------------------- */

const machineOeeRemoveLossBaseCalcV1 =
    machineOeeRemoveLossV1;


machineOeeRemoveLossV1 =
    async function machineOeeRemoveLossCalcV1(
        eventId
    ) {

        await machineOeeRemoveLossBaseCalcV1(
            eventId
        );

        await machineOeeRefreshLiveCalcV1();
    };


/* ---------------------------------------------------------
 * PAGE LOAD / RUN START
 * --------------------------------------------------------- */

window.setTimeout(
    machineOeeRefreshLiveCalcV1,
    500
);


const machineOeeRenderRunningBaseCalcV1 =
    machineOeeRenderRunningRunV1;


machineOeeRenderRunningRunV1 =
    function machineOeeRenderRunningCalcV1(
        run
    ) {

        machineOeeRenderRunningBaseCalcV1(
            run
        );


        window.setTimeout(
            machineOeeRefreshLiveCalcV1,
            50
        );
    };


/* MACHINE_OEE_LIVE_PANEL_V1_END */




/* OEE_OPERATOR_TEXTBOX_AND_LIVE_KPI_V25 */

/* OEE_ADMIN_SHARED_OPERATOR_UI_V3 */
/* ACTUAL_OPERATOR_SELECTION_V25_START */

/* OEE_SINGLE_OPERATOR_SEARCH_V130 */

const ACTUAL_OPERATOR_STORAGE_V1 = (function () {

    const context =
        window.NMTG_MACHINE_OEE_CONTEXT
        || {};

    const machineId =
        context.machine_id
        ? String(context.machine_id)
        : "0";

    return (
        "jms_oee_actual_operator_v1_m"
        + machineId
    );
}());


let machineOeeActualOperatorV1 =
    null;


let machineOeeOperatorMasterV25 =
    [];


/* ---------------------------------------------------------
 * RESOLVED OPERATOR
 * --------------------------------------------------------- */

function machineOeeActualOperatorIdV1() {

    const context =
        window.NMTG_MACHINE_OEE_CONTEXT;


    if (
        !context
        ||
        !(context.is_zone_login || window.NMTG_OEE_ADMIN_ENTRY_V3 === true)
    ) {

        return null;
    }


    return (
        machineOeeActualOperatorV1?.id
        || null
    );
}


function machineOeeActualOperatorEmployeeNoV25() {

    return String(
        machineOeeActualOperatorV1
            ?.employee_no
        || ""
    ).trim();
}


function machineOeeNormalizeOperatorNameV25(
    value
) {

    return String(
        value
        || ""
    )
    .trim()
    .replace(
        /\s+/g,
        " "
    )
    .toLowerCase();
}


function machineOeeSaveActualOperatorV25(
    operator
) {

    machineOeeActualOperatorV1 =
        operator
        || null;


    if (operator) {

        sessionStorage.setItem(
            ACTUAL_OPERATOR_STORAGE_V1,
            JSON.stringify(
                operator
            )
        );

    } else {

        sessionStorage.removeItem(
            ACTUAL_OPERATOR_STORAGE_V1
        );
    }
}


/* ---------------------------------------------------------
 * DISPLAY LABEL
 * --------------------------------------------------------- */

function machineOeeOperatorLabelV130(
    operator
) {

    const code =
        String(
            operator?.employee_no
            || ""
        ).trim();


    const name =
        String(
            operator?.operator_name
            || ""
        ).trim();


    if (
        code
        &&
        name
    ) {

        return (
            code
            + " - "
            + name
        );
    }


    return (
        code
        || name
    );
}


/* ---------------------------------------------------------
 * APPLY SELECTED OPERATOR
 *
 * Keep this existing function name because other OEE
 * logic may already call it.
 * --------------------------------------------------------- */

function machineOeeFillOperatorFieldsV25(
    operator
) {

    const searchInput =
        document.getElementById(
            "machine-oee-operator-search-v130"
        );


    const codeInput =
        document.getElementById(
            "machine-oee-operator-code-v25"
        );


    if (codeInput) {

        codeInput.value =
            operator?.employee_no
            || "";
    }


    if (searchInput) {

        searchInput.value =
            operator
            ? machineOeeOperatorLabelV130(
                operator
            )
            : "";
    }


    machineOeeSaveActualOperatorV25(
        operator
    );
}


/* ---------------------------------------------------------
 * TYPEAHEAD SEARCH
 * --------------------------------------------------------- */

function machineOeeBindOperatorSearchV130() {

    const input =
        document.getElementById(
            "machine-oee-operator-search-v130"
        );


    const codeInput =
        document.getElementById(
            "machine-oee-operator-code-v25"
        );


    const suggestionBox =
        document.getElementById(
            "machine-oee-operator-suggestions-v130"
        );


    if (
        !input
        ||
        !codeInput
        ||
        !suggestionBox
    ) {

        return;
    }


    let visibleRows = [];
    let activeIndex = -1;


    function closeSuggestions() {

        suggestionBox.hidden = true;
        activeIndex = -1;
    }


    function selectOperator(
        operator
    ) {

        machineOeeFillOperatorFieldsV25(
            operator
        );

        closeSuggestions();
    }


    function updateActive() {

        const buttons =
            suggestionBox.querySelectorAll(
                ".oee-operator-suggestion-v130"
            );


        buttons.forEach(
            function(
                button,
                index
            ) {

                button.classList.toggle(
                    "active",
                    index === activeIndex
                );
            }
        );


        if (
            activeIndex >= 0
            &&
            buttons[activeIndex]
        ) {

            buttons[
                activeIndex
            ].scrollIntoView({
                block:
                    "nearest"
            });
        }
    }


    function renderSuggestions() {

        const query =
            machineOeeNormalizeOperatorNameV25(
                input.value
            );


        visibleRows =
            machineOeeOperatorMasterV25
            .filter(
                function(
                    operator
                ) {

                    if (!query) {
                        return true;
                    }


                    const employeeNo =
                        String(
                            operator.employee_no
                            || ""
                        );


                    const operatorName =
                        String(
                            operator.operator_name
                            || ""
                        );


                    const searchText =
                        machineOeeNormalizeOperatorNameV25(
                            employeeNo
                            + " "
                            + operatorName
                        );


                    return searchText.includes(
                        query
                    );
                }
            )
            .slice(
                0,
                20
            );


        suggestionBox.innerHTML =
            "";


        if (!visibleRows.length) {

            closeSuggestions();

            return;
        }


        visibleRows.forEach(
            function(
                operator
            ) {

                const button =
                    document.createElement(
                        "button"
                    );


                button.type =
                    "button";


                button.className =
                    "oee-operator-suggestion-v130";


                button.innerHTML =
                    '<span class="oee-operator-code-v130">'
                    + machineOeeEscapeV1(
                        operator.employee_no
                        || ""
                    )
                    + '</span>'
                    + '<span class="oee-operator-name-v130">'
                    + machineOeeEscapeV1(
                        operator.operator_name
                        || ""
                    )
                    + '</span>';


                button.addEventListener(
                    "mousedown",
                    function(
                        event
                    ) {

                        event.preventDefault();


                        selectOperator(
                            operator
                        );
                    }
                );


                suggestionBox.appendChild(
                    button
                );
            }
        );


        activeIndex = -1;
        suggestionBox.hidden = false;
    }


    function tryExactMatch() {

        const entered =
            machineOeeNormalizeOperatorNameV25(
                input.value
            );


        if (!entered) {

            codeInput.value =
                "";

            machineOeeSaveActualOperatorV25(
                null
            );

            return;
        }


        const exact =
            machineOeeOperatorMasterV25.find(
                function(
                    operator
                ) {

                    const employeeNo =
                        machineOeeNormalizeOperatorNameV25(
                            operator.employee_no
                        );


                    const operatorName =
                        machineOeeNormalizeOperatorNameV25(
                            operator.operator_name
                        );


                    const fullLabel =
                        machineOeeNormalizeOperatorNameV25(
                            machineOeeOperatorLabelV130(
                                operator
                            )
                        );


                    return (
                        entered
                        === employeeNo
                        ||
                        entered
                        === operatorName
                        ||
                        entered
                        === fullLabel
                    );
                }
            );


        if (exact) {

            selectOperator(
                exact
            );

            return;
        }


        codeInput.value =
            "";

        machineOeeSaveActualOperatorV25(
            null
        );
    }


    input.addEventListener(
        "input",
        function() {

            codeInput.value =
                "";

            machineOeeSaveActualOperatorV25(
                null
            );


            renderSuggestions();
        }
    );


    input.addEventListener(
        "focus",
        function() {

            renderSuggestions();
        }
    );


    input.addEventListener(
        "keydown",
        function(
            event
        ) {

            if (
                event.key
                === "ArrowDown"
            ) {

                if (
                    suggestionBox.hidden
                ) {

                    renderSuggestions();
                }


                if (
                    visibleRows.length
                ) {

                    event.preventDefault();


                    activeIndex =
                        Math.min(
                            activeIndex + 1,
                            visibleRows.length - 1
                        );


                    updateActive();
                }


                return;
            }


            if (
                event.key
                === "ArrowUp"
                &&
                visibleRows.length
            ) {

                event.preventDefault();


                activeIndex =
                    Math.max(
                        activeIndex - 1,
                        0
                    );


                updateActive();

                return;
            }


            if (
                event.key
                === "Enter"
                &&
                visibleRows.length
            ) {

                event.preventDefault();


                selectOperator(
                    visibleRows[
                        activeIndex >= 0
                        ? activeIndex
                        : 0
                    ]
                );


                return;
            }


            if (
                event.key
                === "Escape"
            ) {

                closeSuggestions();
            }
        }
    );


    input.addEventListener(
        "blur",
        function() {

            tryExactMatch();


            window.setTimeout(
                function() {

                    closeSuggestions();
                },
                120
            );
        }
    );
}


/* ---------------------------------------------------------
 * INITIALIZE OPERATOR
 * --------------------------------------------------------- */

async function machineOeeInitActualOperatorV1() {

    const context =
        window.NMTG_MACHINE_OEE_CONTEXT;


    const host =
        document.getElementById(
            "machine-oee-actual-operator-host-v1"
        );


    if (
        !host
        ||
        !(context?.is_zone_login || window.NMTG_OEE_ADMIN_ENTRY_V3 === true)
    ) {

        if (host) {

            host.style.display =
                "none";
        }


        return;
    }


    host.style.display = "";

    host.innerHTML = `

        <div
            class="actual-operator-box-v1"
        >

            <div
                class="actual-operator-fields-v25"
            >

                <div
                    class="
                        actual-operator-field-v25
                        actual-operator-search-field-v130
                    "
                >

                    <label>
                        Operator
                    </label>


                    <div
                        class="actual-operator-typeahead-v130"
                    >

                        <input
                            id="machine-oee-operator-search-v130"

                            type="text"

                            autocomplete="off"

                            placeholder="Type operator code or name"
                        >


                        <input
                            id="machine-oee-operator-code-v25"

                            type="hidden"
                        >


                        <div
                            id="machine-oee-operator-suggestions-v130"

                            class="oee-operator-suggestions-v130"

                            hidden
                        ></div>

                    </div>

                </div>


                <div
                    class="oee-zone-supervisor-line-v100"

                    id="machine-oee-zone-supervisor-v98"
                >

                    <span
                        class="oee-zone-supervisor-label-v100"
                    >
                        Zone Supervisor
                    </span>


                    <span
                        class="oee-zone-supervisor-value-v100"
                    >
                        ${machineOeeEscapeV1(
                            context?.zone_supervisor_name
                            || "-"
                        )}
                    </span>

                </div>

            </div>

        </div>
    `;


    try {

        const response =
            await fetch(
                "/api/oee-machine/operator-master",
                {
                    cache:
                        "no-store"
                }
            );


        const data =
            await response.json();


        if (
            !response.ok
            ||
            data.success === false
        ) {

            throw new Error(
                data.error
                ||
                "Unable to load Operator Master."
            );
        }


        machineOeeOperatorMasterV25 =
            Array.isArray(
                data.operators
            )
            ? data.operators
            : [];


        machineOeeBindOperatorSearchV130();


        let saved =
            null;


        try {

            saved =
                JSON.parse(
                    sessionStorage.getItem(
                        ACTUAL_OPERATOR_STORAGE_V1
                    )
                    || "null"
                );

        } catch (_) {

            saved =
                null;
        }


        if (
            saved?.id
        ) {

            const valid =
                machineOeeOperatorMasterV25.find(
                    function(
                        operator
                    ) {

                        return (
                            Number(
                                operator.id
                            )
                            ===
                            Number(
                                saved.id
                            )
                        );
                    }
                );


            if (valid) {

                machineOeeFillOperatorFieldsV25(
                    valid
                );
            }
        }


    } catch (
        error
    ) {

        ERP.toast(
            error.message
            ||
            "Unable to load Operator Master.",
            "error"
        );
    }
}


window.setTimeout(
    machineOeeInitActualOperatorV1,
    100
);


/* ACTUAL_OPERATOR_SELECTION_V25_END */




/* MACHINE_OEE_OPERATION_COMPLETE_V1_START */


/* ---------------------------------------------------------
 * READ FINAL PRODUCTION VALUES
 * --------------------------------------------------------- */

function machineOeeFinalProductionV1() {

    function read(id) {

        const element =
            document.getElementById(id);


        const value =
            Number(
                element?.value
                || 0
            );


        return Number.isFinite(value)
            ? value
            : 0;
    }


    const currentRun =
        machineOeeActiveRunV1
        || machineOeePendingRunV1
        || {};


    return {

        oee_start_time:
            String(
                document.getElementById(
                    "oee-direct-start-time-v3"
                )?.value
                || currentRun.oee_start_time
                || ""
            ).trim(),

        oee_end_time:
            String(
                document.getElementById(
                    "oee-direct-stop-time-v3"
                )?.value
                || currentRun.oee_end_time
                || ""
            ).trim(),

        ok_qty:
            read(
                "machine-oee-ok-qty-v1"
            ),

        rejected_qty:
            read(
                "machine-oee-rejected-qty-v1"
            ),

        hold_qty:
            read(
                "machine-oee-hold-qty-v1"
            ),

        cycle_minutes:
            read(
                "machine-oee-cycle-min-v1"
            ),

        cycle_seconds:
            read(
                "machine-oee-cycle-sec-v1"
            ),

        load_unload_minutes:
            read(
                "machine-oee-load-min-v1"
            ),

        load_unload_seconds:
            read(
                "machine-oee-load-sec-v1"
            )
    };
}


/* ---------------------------------------------------------
 * RENDER COMPLETE ACTION
 * --------------------------------------------------------- */

function machineOeeRenderCompleteActionV1(
    run
) {

    /*
     * LEGACY_COMPLETE_CARD_REMOVED_V6
     *
     * Direct Entry V3 owns the completion controls.
     * Core machineOeeCompleteOperationV1() remains unchanged.
     */
    return;
}


/* ---------------------------------------------------------
 * FETCH CURRENT JC CONTEXT
 * --------------------------------------------------------- */

async function machineOeeCompletionContextV1(
    run
) {

    const context =
        window.NMTG_MACHINE_OEE_CONTEXT;


    const response =
        await fetch(
            "/api/oee-machine/jc-context/"
            +
            encodeURIComponent(
                context.machine_id
            )
            +
            "/"
            +
            encodeURIComponent(
                run.job_card_no
            ),
            {
                cache:"no-store"
            }
        );


    const data =
        await machineOeeReadApiResponseV2(
            response,
            "Job Card completion validation"
        );


    if (
        !response.ok
        ||
        data.success === false
    ) {

        throw new Error(
            data.error
            || "Unable to validate Job Card."
        );
    }


    if (
        String(
            data.status
            || ""
        ).toUpperCase()
        !== "READY"
        ||
        !data.card
    ) {

        throw new Error(
            data.message
            || "Job Card is no longer ready "
               + "for this machine operation."
        );
    }


    return data.card;
}


/* ---------------------------------------------------------
 * COMPLETE
 * --------------------------------------------------------- */

async function machineOeeCompleteOperationV1() {

    const run =
        machineOeeActiveRunV1
        || machineOeePendingRunV1;


    const context =
        window.NMTG_MACHINE_OEE_CONTEXT;


    const button =
        document.getElementById(
            "machine-oee-complete-btn-v1"
        );


    const feedback =
        document.getElementById(
            "machine-oee-complete-feedback-v1"
        );


    if (
        !run
        ||
        !run.run_id
        ||
        !context
    ) {
        return;
    }


    const production =
        machineOeeFinalProductionV1();


    /*
     * OEE_CORE_REASON_RUN_STORAGE_V50
     *
     * Reason is stored against the current machine run.
     * Dynamic UI rebuilds cannot lose the operator choice.
     */
    const rejectionReason =
        machineOeeCoreReasonValueV50(
            "rejection",
            run
        );


    const holdReason =
        machineOeeCoreReasonValueV50(
            "hold",
            run
        );


    if (
        production.rejected_qty > 0
        &&
        !rejectionReason
    ) {

        feedback.style.color =
            "#b91c1c";


        feedback.textContent =
            "Select Rejection Reason.";


        document.getElementById(
            "machine-oee-rejection-reason-v1"
        )?.focus();


        return;
    }


    if (
        production.hold_qty > 0
        &&
        !holdReason
    ) {

        feedback.style.color =
            "#b91c1c";


        feedback.textContent =
            "Select Hold Reason.";


        document.getElementById(
            "machine-oee-hold-reason-v9"
        )?.focus();


        return;
    }


    /* REJECT_AT_UI_V1_GUARD */
    if (production.rejected_qty > 0) {

        const rejectAtSpanV1 =
            await window.machineOeeRejectAtEnsureV1(run);

        if (
            Array.isArray(rejectAtSpanV1)
            &&
            rejectAtSpanV1.length >= 2
        ) {

            const rejectAtValueV1 =
                String(
                    document.getElementById(
                        "machine-oee-reject-at-v1"
                    )?.value
                    || ""
                ).trim();

            if (!rejectAtValueV1) {

                feedback.style.color =
                    "#b91c1c";

                feedback.textContent =
                    "Select the operation where the pieces "
                    + "were rejected.";

                document.getElementById(
                    "machine-oee-reject-at-v1"
                )?.focus();

                return;
            }
        }
    }


    /* OEE_CORE_REMOVE_HOLD_ZERO_BLOCK_V51 */

    /*
     * Zone login = authentication.
     * Actual Operator = human traceability name.
     */
    const actualOperator =
        machineOeeActualOperatorV1;


    if (
        (context.is_zone_login || window.NMTG_OEE_ADMIN_ENTRY_V3 === true)
        &&
        !actualOperator?.id
    ) {

        feedback.style.color =
            "#b91c1c";


        feedback.textContent =
            "Enter Operator Code or Operator Name.";


        return;
    }


    const changedBy =
        actualOperator?.display_name
        || actualOperator?.full_name
        || actualOperator?.username
        || run.operator_name
        || "Operator";


    const completeRemark =
        String(
            document.getElementById(
                "machine-oee-complete-remark-v1"
            )?.value
            || ""
        ).trim();


    button.disabled = true;


    feedback.style.color =
        "#64748b";


    feedback.textContent =
        "Completing operation...";


    try {

        /*
         * 1. Save latest Production Entry first.
         */
        const productionResponse =
            await fetch(
                `/api/oee-machine/run/${run.run_id}/production`,
                {
                    method:"POST",

                    headers:{
                        "Content-Type":
                            "application/json"
                    },

                    body:JSON.stringify(
                        production
                    )
                }
            );


        const productionData =
            await machineOeeReadApiResponseV2(
                productionResponse,
                "Final production save"
            );


        if (
            !productionResponse.ok
            ||
            productionData.success === false
        ) {

            throw new Error(
                productionData.error
                || "Unable to save final production."
            );
        }


        /*
         * Save the current run's A1-A27 before WIP movement.
         *
         * If this save fails, completion stops here.
         */
        if (
            typeof window
                .machineOeeSaveCurrentRunLossesCoreV44
            !== "function"
        ) {

            throw new Error(
                "Current run loss save is not available."
            );
        }


        await window
            .machineOeeSaveCurrentRunLossesCoreV44();


         /*
         * 2. Get Traceability's real next process.
         */
        const card =
            await machineOeeCompletionContextV1(
                run
            );


        const nextProcess =
            String(
                card.next_process
                || "Store"
            ).trim();


        /*
         * 3. Use EXISTING Traceability engine.
         *
         * machine_oee_completion tells backend:
         * - don't create old JC-wise OEE
         * - close the machine run in SAME transaction
         */
        const response =
            await fetch(
                "/api/wip/update",
                {
                    method:"POST",

                    headers:{
                        "Content-Type":
                            "application/json"
                    },

                    body:JSON.stringify({

                        job_card_no:
                            run.job_card_no,

                        item_name:
                            card.item_name,

                        new_stage:
                            nextProcess,

                        changed_by:
                            changedBy,

                        actual_qty:
                            production.ok_qty,

                        ok_qty:
                            production.ok_qty,

                        rejected_qty:
                            production.rejected_qty,

                        reject_at:
                            String(
                                document.getElementById(
                                    "machine-oee-reject-at-v1"
                                )?.value
                                || ""
                            ).trim(),

                        hold_qty:
                            production.hold_qty,

                        rejection_reason:
                            rejectionReason,

                        hold_reason:
                            holdReason,

                        rework_qty:
                            0,

                        rework_remarks:
                            "",

                        stage_remark:
                            completeRemark
                            ||
                            (
                                "Completed from Machine OEE - "
                                +
                                context.machine_no
                            ),

                        machine_oee_completion:
                            true,

                        machine_run_id:
                            run.run_id
                    })
                }
            );


        const data =
            await machineOeeReadApiResponseV2(
                response,
                "Complete Job / Operation"
            );


        if (
            !response.ok
            ||
            data.success === false
        ) {

            throw new Error(
                data.error
                || data.message
                || "Operation completion failed."
            );
        }


        machineOeeActiveRunV1 =
            null;


        machineOeePendingRunV1 =
            null;


        ERP.toast(
            `Completed. Moved to ${data.new_stage || nextProcess}.`,
            "success"
        );


        /*
         * Refresh Machine OEE once so the
         * COMPLETED run is included.
         */
        try {

            await machineOeeRefreshLiveCalcV1();

        } catch (_) {
            // Non-blocking display refresh only.
        }


        /*
         * MACHINE_OEE_STAY_AFTER_COMPLETE_V12
         *
         * Keep operator on the SAME selected machine
         * after completing the current Job Card.
         *
         * Reloading the current machine page gives us
         * a clean state from the backend:
         *
         * - completed run disappears
         * - Job Card input becomes available again
         * - same machine remains selected
         * - Actual Operator remains remembered
         * - Shift remains remembered
         */
        window.setTimeout(
            function() {

                window.location.reload();

            },
            900
        );


    } catch (error) {

        button.disabled =
            false;


        ERP.toast(
            error.message
            || "Operation completion failed.",
            "error"
        );
    }
}


/* ---------------------------------------------------------
 * SHOW COMPLETE ACTION AFTER LOSS ENTRY
 * --------------------------------------------------------- */

const machineOeeRenderLossBaseCompleteV1 =
    machineOeeRenderLossEntryV1;


machineOeeRenderLossEntryV1 =
    async function machineOeeRenderLossCompleteV1(
        run
    ) {

        await machineOeeRenderLossBaseCompleteV1(
            run
        );


        machineOeeRenderCompleteActionV1(
            run
        );
    };


/* MACHINE_OEE_OPERATION_COMPLETE_V1_END */




/* MACHINE_OEE_SAFE_JSON_V2_START */


/*
 * Never use response.json() blindly.
 *
 * If Flask/Waitress sends HTML because of a 404/500/redirect,
 * show a useful message instead of:
 *
 * Unexpected token '<'
 */
async function machineOeeReadApiResponseV2(
    response,
    operationName
) {

    const contentType =
        String(
            response.headers.get(
                "content-type"
            )
            || ""
        ).toLowerCase();


    if (
        contentType.includes(
            "application/json"
        )
    ) {

        return await response.json();
    }


    const rawText =
        await response.text();


    const plainText =
        String(
            rawText
            || ""
        )
        .replace(
            /<script[\s\S]*?<\/script>/gi,
            " "
        )
        .replace(
            /<style[\s\S]*?<\/style>/gi,
            " "
        )
        .replace(
            /<[^>]+>/g,
            " "
        )
        .replace(
            /\s+/g,
            " "
        )
        .trim();


    const details =
        plainText
            ? plainText.slice(0, 350)
            : "Server returned a non-JSON response.";


    throw new Error(
        `${operationName} failed `
        +
        `(HTTP ${response.status}). `
        +
        details
    );
}


/* MACHINE_OEE_SAFE_JSON_V2_END */




/* MACHINE_OEE_RUN_COMPLETION_CONTEXT_V2_START */


/*
 * Completion context now comes directly from run_id.
 *
 * We no longer call:
 * /api/oee-machine/jc-context/<machine>/<jc>
 *
 * That lookup is useful while scanning a NEW JC,
 * but unnecessary once a Machine Run already exists.
 */
machineOeeCompletionContextV1 =
    async function machineOeeCompletionContextRunV2(
        run
    ) {

        if (
            !run
            ||
            !run.run_id
        ) {

            throw new Error(
                "Valid Machine Run is required."
            );
        }


        const response =
            await fetch(
                `/api/oee-machine/run/${run.run_id}/completion-context`,
                {
                    cache:"no-store"
                }
            );


        const data =
            await machineOeeReadApiResponseV2(
                response,
                "Job Card completion validation"
            );


        if (
            !response.ok
            ||
            data.success === false
        ) {

            throw new Error(
                data.error
                || "Unable to validate Job Card completion."
            );
        }


        if (!data.card) {

            throw new Error(
                "Completion Job Card context was not returned."
            );
        }


        return data.card;
    };


/* MACHINE_OEE_RUN_COMPLETION_CONTEXT_V2_END */




/* MACHINE_OEE_READY_BUTTON_FIX_V3 */

let machineOeeReadyStartLockV3 = false;


/*
 * The FAST JC renderer currently displays
 * "Ready to Start" as a visual status control.
 *
 * Make the rendered control an actual start action.
 */
function machineOeeWireReadyStartV3() {

    const elements =
        Array.from(
            document.querySelectorAll(
                "button, div, span"
            )
        );


    for (const element of elements) {

        /*
         * Use only the smallest element containing
         * the Ready-to-Start text.
         */
        const directText =
            Array.from(
                element.childNodes
            )
            .filter(
                node =>
                    node.nodeType ===
                    Node.TEXT_NODE
            )
            .map(
                node =>
                    String(
                        node.textContent
                        || ""
                    )
            )
            .join(" ")
            .replace(/\s+/g, " ")
            .trim();


        const fullText =
            String(
                element.textContent
                || ""
            )
            .replace(/\s+/g, " ")
            .trim();


        const text =
            directText
            || fullText;


        if (
            !/Ready to Start$/i.test(text)
        ) {
            continue;
        }


        /*
         * Avoid selecting a large parent container.
         */
        const childHasReadyText =
            Array.from(
                element.children
            ).some(
                child =>
                    /Ready to Start$/i.test(
                        String(
                            child.textContent
                            || ""
                        )
                        .replace(/\s+/g, " ")
                        .trim()
                    )
            );


        if (childHasReadyText) {
            continue;
        }


        element.dataset.machineOeeReadyStartV3 =
            "1";


        /*
         * In case it was rendered disabled.
         */
        element.removeAttribute(
            "disabled"
        );


        element.style.pointerEvents =
            "auto";


        element.style.cursor =
            "pointer";


        element.style.userSelect =
            "none";


        element.setAttribute(
            "role",
            "button"
        );


        if (
            !element.hasAttribute(
                "tabindex"
            )
        ) {

            element.tabIndex = 0;
        }
    }
}


/*
 * Use capture mode so only ONE Start request is made,
 * even if an old handler exists on the status element.
 */
document.addEventListener(
    "click",

    async function(event) {

        const target =
            event.target.closest(
                '[data-machine-oee-ready-start-v3="1"]'
            );


        if (!target) {
            return;
        }


        event.preventDefault();
        event.stopImmediatePropagation();


        if (
            machineOeeReadyStartLockV3
        ) {
            return;
        }


        if (
            typeof machineOeeStartRunV1
            !== "function"
        ) {

            ERP.toast("Start Run function is not available.", "info");

            return;
        }


        machineOeeReadyStartLockV3 =
            true;


        try {

            await machineOeeStartRunV1();

        } finally {

            window.setTimeout(
                function() {

                    machineOeeReadyStartLockV3 =
                        false;

                },
                1000
            );
        }
    },

    true
);


/*
 * Keyboard support.
 */
document.addEventListener(
    "keydown",

    function(event) {

        const target =
            event.target.closest(
                '[data-machine-oee-ready-start-v3="1"]'
            );


        if (!target) {
            return;
        }


        if (
            event.key !== "Enter"
            &&
            event.key !== " "
        ) {
            return;
        }


        event.preventDefault();

        target.click();
    }
);


/*
 * JC result is rendered dynamically after Fetch,
 * therefore watch for newly-rendered Ready controls.
 */
const machineOeeReadyObserverV3 =
    new MutationObserver(
        function() {

            machineOeeWireReadyStartV3();

        }
    );


machineOeeReadyObserverV3.observe(
    document.body,
    {
        childList: true,
        subtree: true
    }
);


window.setTimeout(
    machineOeeWireReadyStartV3,
    100
);




/* OEE_CORE_FLOW_CLEANUP_V1 - DUPLICATE_SMART_ACTION_REMOVED */

/* ==========================================================
   MACHINE_OEE_JOBCARD_NATIVE_V1
   ========================================================== */

(function () {

    let jobCardUiTimerV1 =
        null;


    /* ------------------------------------------------------
       NORMALIZE TEXT
       ------------------------------------------------------ */

    function jcNativeTextV1(
        value
    ) {

        return String(
            value || ""
        )
        .replace(/\s+/g, " ")
        .trim();
    }


    /* ------------------------------------------------------
       FIND JOB CARD INPUT
       ------------------------------------------------------ */

    function jcNativeInputV1() {

        const inputs =
            Array.from(
                document.querySelectorAll(
                    'input[type="text"], input:not([type])'
                )
            );


        return (
            inputs.find(
                function (input) {

                    const id =
                        jcNativeTextV1(
                            input.id
                        ).toLowerCase();


                    const placeholder =
                        jcNativeTextV1(
                            input.placeholder
                        ).toLowerCase();


                    return (
                        (
                            id.includes("job")
                            &&
                            id.includes("card")
                        )
                        ||
                        (
                            id.includes("jc")
                            &&
                            !id.includes("actual")
                        )
                        ||
                        placeholder.includes(
                            "job card"
                        )
                    );
                }
            )
            || null
        );
    }


    /* ------------------------------------------------------
       FIND JOB CARD CARD
       ------------------------------------------------------ */

    function jcNativeCardV1() {

        const input =
            jcNativeInputV1();


        if (!input) {
            return null;
        }


        let node =
            input;


        while (
            node
            &&
            node !== document.body
        ) {

            const value =
                jcNativeTextV1(
                    node.textContent
                ).toLowerCase();


            if (
                value.includes(
                    "job card"
                )
                &&
                (
                    node.tagName === "SECTION"
                    ||
                    node.classList.contains(
                        "card"
                    )
                    ||
                    node.classList.contains(
                        "machine-card-v1"
                    )
                    ||
                    node.classList.contains(
                        "machine-page-card-v1"
                    )
                )
            ) {

                return node;
            }


            node =
                node.parentElement;
        }


        return (
            input.closest(
                "section"
            )
            ||
            input.parentElement
        );
    }


    /* ------------------------------------------------------
       FIND FETCH BUTTON
       ------------------------------------------------------ */

    function jcNativeFetchButtonV1() {

        const card =
            jcNativeCardV1();


        if (!card) {
            return null;
        }


        return (
            Array.from(
                card.querySelectorAll(
                    "button"
                )
            )
            .find(
                function (button) {

                    const value =
                        jcNativeTextV1(
                            button.textContent
                        ).toLowerCase();


                    return (
                        value === "fetch"
                        ||
                        value.includes(
                            "fetch job"
                        )
                        ||
                        value.includes(
                            "check job"
                        )
                    );
                }
            )
            || null
        );
    }


    /* ------------------------------------------------------
       SECTION HEADER
       ------------------------------------------------------ */

    function jcNativeSectionHeaderV1(
        card
    ) {

        if (
            !card
            ||
            card.querySelector(
                ".machine-oee-jc-section-head-v1"
            )
        ) {

            return;
        }


        const header =
            document.createElement(
                "div"
            );


        header.className =
            "machine-oee-jc-section-head-v1";


        header.innerHTML = `

            <span
                class="machine-oee-jc-section-icon-v1"
                aria-hidden="true"
            >
                <i class="fa fa-barcode"></i>
            </span>


            <span
                class="machine-oee-jc-section-title-v1"
            >

                <strong>
                    Job Card
                </strong>
            </span>
        `;


        card.insertBefore(
            header,
            card.firstChild
        );
    }


    /* ------------------------------------------------------
       FETCH BUTTON ICON
       ------------------------------------------------------ */

    function jcNativeDecorateFetchV1() {

        const button =
            jcNativeFetchButtonV1();


        if (
            !button
            ||
            button.dataset
                .machineOeeFetchFaV1
            === "1"
        ) {

            return;
        }


        button.dataset
            .machineOeeFetchFaV1 =
            "1";


        button.classList.add(
            "machine-oee-jc-fetch-v1"
        );


        button.innerHTML = `

            <i
                class="fa fa-search"
                aria-hidden="true"
            ></i>

            <span>
                Fetch
            </span>
        `;
    }


    /* ------------------------------------------------------
       FIELD ICON MAP
       ------------------------------------------------------ */

    function jcNativeIconClassV1(
        label
    ) {

        const value =
            jcNativeTextV1(
                label
            ).toLowerCase();


        if (
            value === "job card"
            ||
            value.includes(
                "job card"
            )
        ) {

            return "fa-id-card";
        }


        if (
            value === "item"
            ||
            value.includes(
                "part"
            )
        ) {

            return "fa-cube";
        }


        if (
            value.includes(
                "current process"
            )
        ) {

            return "fa-cogs";
        }


        if (
            value.includes(
                "next process"
            )
        ) {

            return "fa-level-up";
        }


        if (
            value.includes(
                "available qty"
            )
            ||
            value.includes(
                "quantity"
            )
        ) {

            return "fa-cubes";
        }


        if (
            value.includes(
                "selected machine"
            )
            ||
            value === "machine"
        ) {

            return "fa-microchip";
        }


        return "fa-info-circle";
    }


    /* ------------------------------------------------------
       FIND FETCHED RESULT
       ------------------------------------------------------ */

    function jcNativeResultPanelV1(
        card
    ) {

        if (!card) {
            return null;
        }


        const candidates =
            Array.from(
                card.querySelectorAll(
                    "div, section"
                )
            )
            .filter(
                function (node) {

                    const value =
                        jcNativeTextV1(
                            node.textContent
                        ).toLowerCase();


                    return (
                        value.includes(
                            "current process"
                        )
                        &&
                        (
                            value.includes(
                                "available qty"
                            )
                            ||
                            value.includes(
                                "selected machine"
                            )
                        )
                    );
                }
            );


        if (!candidates.length) {
            return null;
        }


        /*
         * Use the smallest matching container.
         */
        candidates.sort(
            function (a, b) {

                return (
                    jcNativeTextV1(
                        a.textContent
                    ).length
                    -
                    jcNativeTextV1(
                        b.textContent
                    ).length
                );
            }
        );


        return candidates[0];
    }


    /* ------------------------------------------------------
       DECORATE FETCHED INFO
       ------------------------------------------------------ */

    function jcNativeDecorateResultV1() {

        const card =
            jcNativeCardV1();


        if (!card) {
            return;
        }


        const result =
            jcNativeResultPanelV1(
                card
            );


        if (!result) {
            return;
        }


        result.classList.add(
            "machine-oee-jc-result-v1"
        );


        const labels =
            Array.from(
                result.querySelectorAll(
                    "label, small, span, div"
                )
            )
            .filter(
                function (node) {

                    const value =
                        jcNativeTextV1(
                            node.textContent
                        ).toLowerCase();


                    return [
                        "job card",
                        "item",
                        "current process",
                        "next process",
                        "available qty",
                        "selected machine"
                    ].includes(
                        value
                    );
                }
            );


        for (const label of labels) {

            const labelText =
                jcNativeTextV1(
                    label.textContent
                );


            let box =
                label.parentElement;


            if (
                !box
                ||
                box === result
            ) {

                continue;
            }


            box.dataset
                .machineOeeJcInfoV1 =
                "1";


            if (
                labelText.toLowerCase()
                    === "job card"
                ||
                labelText.toLowerCase()
                    === "current process"
            ) {

                box.classList.add(
                    "machine-oee-jc-info-primary-v1"
                );
            }


            if (
                label.dataset
                    .machineOeeLabelFaV1
                === "1"
            ) {

                continue;
            }


            label.dataset
                .machineOeeLabelFaV1 =
                "1";


            label.classList.add(
                "machine-oee-jc-info-label-v1"
            );


            const icon =
                jcNativeIconClassV1(
                    labelText
                );


            label.insertAdjacentHTML(
                "afterbegin",
                `

                <i
                    class="fa ${icon}"
                    aria-hidden="true"
                ></i>

                `
            );
        }
    }


    /* ------------------------------------------------------
       READY BUTTON
       REMOVE DAMAGED SYMBOLS
       USE FONT AWESOME PLAY ICON
       ------------------------------------------------------ */

    function jcNativeReadyButtonV1() {

        const candidates =
            Array.from(
                document.querySelectorAll(
                    "button, [role='button'], div, span"
                )
            );


        for (const element of candidates) {

            const value =
                jcNativeTextV1(
                    element.textContent
                );


            if (
                !/ready to start$/i.test(
                    value
                )
            ) {

                continue;
            }


            const childHasSame =
                Array.from(
                    element.children
                )
                .some(
                    function (child) {

                        return /ready to start$/i.test(
                            jcNativeTextV1(
                                child.textContent
                            )
                        );
                    }
                );


            if (childHasSame) {
                continue;
            }


            if (
                element.dataset
                    .machineOeeReadyFaV1
                === "1"
            ) {

                continue;
            }


            element.dataset
                .machineOeeReadyFaV1 =
                "1";


            element.classList.add(
                "machine-oee-ready-fa-v1"
            );


            element.innerHTML = `

                <i
                    class="fa fa-play-circle"
                    aria-hidden="true"
                ></i>

                <span>
                    Ready to Start
                </span>
            `;
        }
    }


    /* ------------------------------------------------------
       SMART ACTION BUTTON ICON
       ------------------------------------------------------ */

    function jcNativeSmartActionV1() {

        const button =
            document.getElementById(
                "machine-oee-smart-action-btn-v1"
            );


        if (!button) {
            return;
        }


        const value =
            jcNativeTextV1(
                button.textContent
            ).toLowerCase();


        let icon =
            "fa-search";


        if (
            value.includes(
                "receive"
            )
        ) {

            icon =
                "fa-download";
        }


        else if (
            value.includes(
                "start"
            )
        ) {

            icon =
                "fa-play";
        }


        else if (
            value.includes(
                "not ready"
            )
            ||
            value.includes(
                "blocked"
            )
        ) {

            icon =
                "fa-lock";
        }


        const currentIcon =
            button.querySelector(
                "i"
            );


        if (
            currentIcon
            &&
            currentIcon.classList.contains(
                icon
            )
        ) {

            return;
        }


        const label =
            jcNativeTextV1(
                button.textContent
            );


        button.innerHTML = `

            <i
                class="fa ${icon}"
                aria-hidden="true"
            ></i>

            <span>
                ${label}
            </span>
        `;
    }


    /* ------------------------------------------------------
       INIT
       ------------------------------------------------------ */

    function jcNativeInitV1() {

        const card =
            jcNativeCardV1();


        const input =
            jcNativeInputV1();


        if (
            !card
            ||
            !input
        ) {

            return;
        }


        card.classList.add(
            "machine-oee-jc-native-v1"
        );


        input.dataset
            .machineOeeJcInputV1 =
            "1";


        jcNativeSectionHeaderV1(
            card
        );


        jcNativeDecorateFetchV1();

        jcNativeDecorateResultV1();

        jcNativeReadyButtonV1();

        jcNativeSmartActionV1();
    }


    /* ------------------------------------------------------
       DYNAMIC OBSERVER
       ------------------------------------------------------ */

    const observer =
        new MutationObserver(
            function () {

                window.clearTimeout(
                    jobCardUiTimerV1
                );


                jobCardUiTimerV1 =
                    window.setTimeout(
                        jcNativeInitV1,
                        80
                    );
            }
        );


    observer.observe(
        document.body,
        {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: [
                "class",
                "disabled"
            ]
        }
    );


    window.setTimeout(
        jcNativeInitV1,
        100
    );


    window.setTimeout(
        jcNativeInitV1,
        500
    );

})();


/* ==========================================================
   MACHINE_OEE_JOBCARD_NATIVE_V1_END
   ========================================================== */














/* ==========================================================
   MACHINE_OEE_DIRECT_ENTRY_V3
   ========================================================== */

(function () {

    let directTimerV3 =
        null;


    let directLossMasterV3 =
        [];


    let directLossRowsV3 =
        [];


    let directLossLoadedRunV3 =
        0;


    let directBusyV3 =
        false;


    /* ------------------------------------------------------
       HELPERS
       ------------------------------------------------------ */

    function directNumberV3(value) {

        const number =
            Number(
                value || 0
            );


        return Number.isFinite(number)
            ? number
            : 0;
    }


    function directEscapeV3(value) {

        return String(
            value ?? ""
        )
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
    }


    function directRunV3() {

        try {

            return (
                machineOeeActiveRunV1
                ||
                machineOeePendingRunV1
                ||
                null
            );

        } catch (_) {

            return null;
        }
    }


    function directRunIdV3() {

        const run =
            directRunV3();


        return Number(
            run?.run_id
            || run?.id
            || 0
        );
    }


    function directTimeV3(value) {

        if (!value) {
            return "";
        }


        const raw =
            String(value);


        const match =
            raw.match(
                /(\d{2}):(\d{2})(?::\d{2})?/
            );


        if (match) {

            return (
                match[1]
                + ":"
                + match[2]
            );
        }


        try {

            const date =
                new Date(value);


            if (
                !Number.isNaN(
                    date.getTime()
                )
            ) {

                return (
                    String(
                        date.getHours()
                    ).padStart(2, "0")
                    +
                    ":"
                    +
                    String(
                        date.getMinutes()
                    ).padStart(2, "0")
                );
            }

        } catch (_) {
        }


        return "";
    }


    /* ------------------------------------------------------
       EXISTING REAL INPUTS
       ------------------------------------------------------ */

    function directInputsV3() {

        return {

            ok:
                document.getElementById(
                    "machine-oee-ok-qty-v1"
                ),

            reject:
                document.getElementById(
                    "machine-oee-rejected-qty-v1"
                ),

            hold:
                document.getElementById(
                    "machine-oee-hold-qty-v1"
                ),

            cycleMin:
                document.getElementById(
                    "machine-oee-cycle-min-v1"
                ),

            cycleSec:
                document.getElementById(
                    "machine-oee-cycle-sec-v1"
                ),

            loadMin:
                document.getElementById(
                    "machine-oee-load-min-v1"
                ),

            loadSec:
                document.getElementById(
                    "machine-oee-load-sec-v1"
                ),

            rejectionReason:
                document.getElementById(
                    "machine-oee-rejection-reason-v1"
                ),

            completionRemark:
                document.getElementById(
                    "machine-oee-complete-remark-v1"
                ),

            completeButton:
                document.getElementById(
                    "machine-oee-complete-btn-v1"
                )
        };
    }


    /* ------------------------------------------------------
       SOURCE SHELL FINDER
       ------------------------------------------------------ */

    function directCommonParentV3(
        first,
        requiredIds
    ) {

        if (!first) {
            return null;
        }


        let node =
            first.parentElement;


        while (
            node
            &&
            node !== document.body
        ) {

            const hasAll =
                requiredIds.every(
                    function(id) {

                        return Boolean(
                            node.querySelector(
                                "#" + id
                            )
                        );
                    }
                );


            if (hasAll) {
                return node;
            }


            node =
                node.parentElement;
        }


        return null;
    }


    /* ------------------------------------------------------
       BUILD WORKSPACE
       ------------------------------------------------------ */

    function directBuildV3() {

        const inputs =
            directInputsV3();


        if (
            !inputs.ok
            ||
            !inputs.reject
            ||
            !inputs.hold
        ) {

            return null;
        }


        let workspace =
            document.getElementById(
                "machine-oee-direct-entry-v3"
            );


        if (workspace) {
            return workspace;
        }


        const productionShell =
            directCommonParentV3(
                inputs.ok,
                [
                    "machine-oee-rejected-qty-v1",
                    "machine-oee-hold-qty-v1",
                    "machine-oee-cycle-min-v1",
                    "machine-oee-load-min-v1"
                ]
            );


        if (!productionShell) {
            return null;
        }


        workspace =
            document.createElement(
                "section"
            );


        workspace.id =
            "machine-oee-direct-entry-v3";


        workspace.innerHTML = `

            <div class="oee-direct-head-v3">

                <div class="oee-direct-title-v3">

                    <span
                        class="oee-direct-title-icon-v3"
                    >
                        <i
                            class="fa fa-tachometer"
                            aria-hidden="true"
                        ></i>
                    </span>


                    <span>

                        <strong>
                            OEE Entry
                        </strong>
                    </span>

                </div>


                <span
                    class="oee-direct-run-status-v3"
                >

                    <i
                        class="fa fa-cog"
                        aria-hidden="true"
                    ></i>

                    Machine Running

                </span>

            </div>


            <div class="oee-direct-body-v3">


                <div class="oee-direct-section-v3">

                    <div
                        class="oee-direct-section-head-v3"
                    >

                        <div
                            class="oee-direct-section-title-v3"
                        >

                            <i
                                class="fa fa-cubes"
                                aria-hidden="true"
                            ></i>

                            Production &amp; Time

                        </div>
                    </div>


                    <div
                        class="oee-direct-production-grid-v3"
                    >

                        <!-- MACHINE_OEE_QTY_COUNTERS_V8 -->

                        <div
                            class="
                                oee-direct-field-v3
                                oee-qty-field-v8
                                ok
                            "
                        >

                            <label>

                                <i
                                    class="fa fa-check-circle"
                                    aria-hidden="true"
                                ></i>

                                OK Qty

                            </label>


                            <div
                                class="
                                    oee-qty-counter-v8
                                    ok
                                "
                            >

                                <button
                                    type="button"
                                    class="oee-qty-btn-v8"
                                    data-qty-target-v8="machine-oee-ok-qty-v1"
                                    data-qty-delta-v8="-1"
                                    aria-label="Decrease OK Qty"
                                >

                                    <i
                                        class="fa fa-minus"
                                        aria-hidden="true"
                                    ></i>

                                </button>


                                <div
                                    id="oee-direct-ok-slot-v3"
                                    class="oee-qty-input-slot-v8"
                                ></div>


                                <button
                                    type="button"
                                    class="oee-qty-btn-v8"
                                    data-qty-target-v8="machine-oee-ok-qty-v1"
                                    data-qty-delta-v8="1"
                                    aria-label="Increase OK Qty"
                                >

                                    <i
                                        class="fa fa-plus"
                                        aria-hidden="true"
                                    ></i>

                                </button>

                            </div>

                        </div>


                        <div
                            class="
                                oee-direct-field-v3
                                oee-qty-field-v8
                                reject
                            "
                        >

                            <label>

                                <i
                                    class="fa fa-times-circle"
                                    aria-hidden="true"
                                ></i>

                                Rejected Qty

                            </label>


                            <div
                                class="
                                    oee-qty-counter-v8
                                    reject
                                "
                            >

                                <button
                                    type="button"
                                    class="oee-qty-btn-v8"
                                    data-qty-target-v8="machine-oee-rejected-qty-v1"
                                    data-qty-delta-v8="-1"
                                    aria-label="Decrease Rejected Qty"
                                >

                                    <i
                                        class="fa fa-minus"
                                        aria-hidden="true"
                                    ></i>

                                </button>


                                <div
                                    id="oee-direct-reject-slot-v3"
                                    class="oee-qty-input-slot-v8"
                                ></div>


                                <button
                                    type="button"
                                    class="oee-qty-btn-v8"
                                    data-qty-target-v8="machine-oee-rejected-qty-v1"
                                    data-qty-delta-v8="1"
                                    aria-label="Increase Rejected Qty"
                                >

                                    <i
                                        class="fa fa-plus"
                                        aria-hidden="true"
                                    ></i>

                                </button>

                            </div>

                        </div>


                        <div
                            class="
                                oee-direct-field-v3
                                oee-qty-field-v8
                                hold
                            "
                        >

                            <label>

                                <i
                                    class="fa fa-pause-circle"
                                    aria-hidden="true"
                                ></i>

                                Rework Qty

                            </label>


                            <div
                                class="
                                    oee-qty-counter-v8
                                    hold
                                "
                            >

                                <button
                                    type="button"
                                    class="oee-qty-btn-v8"
                                    data-qty-target-v8="machine-oee-hold-qty-v1"
                                    data-qty-delta-v8="-1"
                                    aria-label="Decrease Hold Qty"
                                >

                                    <i
                                        class="fa fa-minus"
                                        aria-hidden="true"
                                    ></i>

                                </button>


                                <div
                                    id="oee-direct-hold-slot-v3"
                                    class="oee-qty-input-slot-v8"
                                ></div>


                                <button
                                    type="button"
                                    class="oee-qty-btn-v8"
                                    data-qty-target-v8="machine-oee-hold-qty-v1"
                                    data-qty-delta-v8="1"
                                    aria-label="Increase Hold Qty"
                                >

                                    <i
                                        class="fa fa-plus"
                                        aria-hidden="true"
                                    ></i>

                                </button>

                            </div>

                        </div>


                        <input
                            id="oee-direct-available-qty-v3"
                            type="hidden"
                            value=""
                        >


                        <div
                            id="oee-direct-qty-reasons-v9"
                            class="oee-direct-qty-reasons-v9"
                        ></div>


                        <div
                            class="oee-direct-field-v3"
                        >

                            <label>

                                <i
                                    class="fa fa-play-circle"
                                    aria-hidden="true"
                                ></i>

                                Start Time

                            </label>


                            <input
                                id="oee-direct-start-time-v3"
                                type="text"
                                inputmode="numeric"
                                autocomplete="off"
                                placeholder="HH:MM:SS"
                            >

                            <div
                                id="oee-direct-start-hint-v1"
                                style="display:none;margin-top:4px;font-size:11px;color:#2490ef;line-height:1.35;"
                            ></div>

                        </div>


                        <div
                            class="oee-direct-field-v3"
                        >

                            <label>

                                <i
                                    class="fa fa-stop-circle"
                                    aria-hidden="true"
                                ></i>

                                Stop Time

                            </label>


                            <input
                                id="oee-direct-stop-time-v3"
                                type="text"
                                inputmode="numeric"
                                autocomplete="off"
                                placeholder="HH:MM:SS"
                            >

                        </div>


                        <div
                            class="
                                oee-direct-field-v3
                                wide
                            "
                        >

                            <label>

                                <i
                                    class="fa fa-clock-o"
                                    aria-hidden="true"
                                ></i>

                                Cycle Time

                            </label>


                            <div
                                class="oee-direct-time-pair-v3"
                            >

                                <div
                                    id="oee-direct-cycle-min-slot-v3"
                                    class="oee-direct-time-input-v3"
                                >
                                    <span>min</span>
                                </div>


                                <div
                                    id="oee-direct-cycle-sec-slot-v3"
                                    class="oee-direct-time-input-v3"
                                >
                                    <span>sec</span>
                                </div>

                            </div>

                        </div>


                        <div
                            class="oee-direct-field-v3"
                        >

                            <label>

                                <i
                                    class="fa fa-exchange"
                                    aria-hidden="true"
                                ></i>

                                Load / Unload

                            </label>


                            <div
                                class="oee-direct-time-pair-v3"
                            >

                                <div
                                    id="oee-direct-load-min-slot-v3"
                                    class="oee-direct-time-input-v3"
                                >
                                    <span>min</span>
                                </div>


                                <div
                                    id="oee-direct-load-sec-slot-v3"
                                    class="oee-direct-time-input-v3"
                                >
                                    <span>sec</span>
                                </div>

                            </div>

                        </div>

                    </div>

                </div>


                <div class="oee-direct-section-v3">

                    <div
                        class="oee-direct-section-head-v3"
                    >

                        <button
                            id="oee-direct-loss-toggle-v3"
                            class="
                                oee-direct-section-title-v3
                                oee-loss-title-toggle-v62
                            "
                            type="button"
                            aria-expanded="true"
                        >

                            <i
                                class="fa fa-clock-o"
                                aria-hidden="true"
                            ></i>

                            <span>
                                Losses
                            </span>

                            <i
                                class="
                                    fa
                                    fa-chevron-up
                                    oee-loss-title-chevron-v62
                                "
                                aria-hidden="true"
                            ></i>

                        </button>
                    </div>


                    <div
                        id="oee-direct-loss-grid-v3"
                    >

                        <div
                            style="
                                grid-column:1 / -1;
                                color:#6b7280;
                                font-size:10px;
                            "
                        >

                            Loading loss master...

                        </div>

                    </div>

                </div>


                <div class="oee-direct-section-v3">

                    <div
                        class="oee-direct-section-head-v3"
                    >

                        <div
                            class="oee-direct-section-title-v3"
                        >

                            <i
                                class="fa fa-check-square-o"
                                aria-hidden="true"
                            ></i>

                            Operation Completion

                        </div>

                    </div>


                    <div
                        class="oee-direct-completion-grid-v3"
                    >

                        <div
                            class="oee-direct-field-v3"
                        >

                            <label>

                                <i
                                    class="fa fa-exclamation-circle"
                                    aria-hidden="true"
                                ></i>

                                Rejection Reason

                            </label>


                            <div
                                id="oee-direct-rejection-slot-v3"
                            >

                                <input
                                    id="machine-oee-rejection-reason-v1"
                                    type="text"
                                    placeholder="Enter only if required"
                                >

                            </div>

                        </div>


                        <!-- REJECT_AT_UI_V1_FIELD -->
                        <div
                            class="oee-direct-field-v3"
                            id="oee-direct-reject-at-field-v1"
                            style="display:none;"
                        >

                            <label>

                                <i
                                    class="fa fa-crosshairs"
                                    aria-hidden="true"
                                ></i>

                                Rejected At

                            </label>


                            <div
                                id="oee-direct-reject-at-slot-v1"
                            >

                                <select
                                    id="machine-oee-reject-at-v1"
                                >
                                    <option value="">
                                        Select operation
                                    </option>
                                </select>

                            </div>

                        </div>


                        <div
                            class="oee-direct-field-v3"
                        >

                            <label>

                                <i
                                    class="fa fa-comment-o"
                                    aria-hidden="true"
                                ></i>

                                Completion Remark

                            </label>


                            <div
                                id="oee-direct-remark-slot-v3"
                            >

                                <input
                                    id="machine-oee-complete-remark-v1"
                                    type="text"
                                    placeholder="Optional"
                                >

                            </div>

                        </div>

                    </div>

                </div>


                <div
                    class="oee-direct-actions-v3"
                >

                    <div
                        id="oee-direct-feedback-v3"
                        class="oee-direct-feedback-v3"
                    ></div>


                    <div
                        id="machine-oee-complete-feedback-v1"
                        class="oee-direct-feedback-v3"
                    ></div>


                    <button
                        id="oee-direct-save-v3"
                        class="
                            oee-direct-button-v3
                            oee-direct-save-v3
                        "
                        type="button"
                    >

                        <i
                            class="fa fa-floppy-o"
                            aria-hidden="true"
                        ></i>

                        <span>
                            Save Progress
                        </span>

                    </button>


                    <div
                        id="oee-direct-complete-slot-v3"
                    >

                        <button
                            id="machine-oee-complete-btn-v1"
                            type="button"
                            class="
                                oee-direct-button-v3
                                oee-direct-complete-v3
                            "
                            onclick="
                                machineOeeCompleteOperationV1()
                            "
                        >

                            <i
                                class="fa fa-check"
                                aria-hidden="true"
                            ></i>

                            <span>
                                Complete Operation
                            </span>

                        </button>

                    </div>

                </div>


            </div>
        `;


        productionShell.parentNode.insertBefore(
            workspace,
            productionShell
        );


        return workspace;
    }


    /* ------------------------------------------------------
       MOVE EXISTING REAL INPUTS
       ------------------------------------------------------ */

    function directMoveInputV3(
        input,
        slotId
    ) {

        const slot =
            document.getElementById(
                slotId
            );


        if (
            !input
            ||
            !slot
            ||
            slot.contains(input)
        ) {

            return;
        }


        slot.insertBefore(
            input,
            slot.firstChild
        );
    }


    function directMoveInputsV3() {

        const inputs =
            directInputsV3();


        directMoveInputV3(
            inputs.ok,
            "oee-direct-ok-slot-v3"
        );


        directMoveInputV3(
            inputs.reject,
            "oee-direct-reject-slot-v3"
        );


        directMoveInputV3(
            inputs.hold,
            "oee-direct-hold-slot-v3"
        );


        directMoveInputV3(
            inputs.cycleMin,
            "oee-direct-cycle-min-slot-v3"
        );


        directMoveInputV3(
            inputs.cycleSec,
            "oee-direct-cycle-sec-slot-v3"
        );


        directMoveInputV3(
            inputs.loadMin,
            "oee-direct-load-min-slot-v3"
        );


        directMoveInputV3(
            inputs.loadSec,
            "oee-direct-load-sec-slot-v3"
        );


        directMoveInputV3(
            inputs.rejectionReason,
            "oee-direct-rejection-slot-v3"
        );


        directMoveInputV3(
            inputs.completionRemark,
            "oee-direct-remark-slot-v3"
        );


        if (
            inputs.completeButton
        ) {

            const slot =
                document.getElementById(
                    "oee-direct-complete-slot-v3"
                );


            if (
                slot
                &&
                !slot.contains(
                    inputs.completeButton
                )
            ) {

                inputs.completeButton
                    .classList.add(
                        "oee-direct-button-v3",
                        "oee-direct-complete-v3"
                    );


                inputs.completeButton.innerHTML = `

                    <i
                        class="fa fa-check"
                        aria-hidden="true"
                    ></i>

                    <span>
                        Complete Operation
                    </span>
                `;


                slot.appendChild(
                    inputs.completeButton
                );
            }
        }
    }


    /* ------------------------------------------------------
       HIDE OLD PRODUCTION / LOSS / COMPLETE UI
       after real inputs are moved.
       ------------------------------------------------------ */

    function directHideOldUiV3() {

        const inputs =
            directInputsV3();


        const workspace =
            document.getElementById(
                "machine-oee-direct-entry-v3"
            );


        if (!workspace) {
            return;
        }


        /*
         * Old production shell.
         */
        const productionShell =
            directCommonParentV3(
                inputs.ok,
                []
            );


        /*
         * Find containers by their old titles instead.
         */
        const all =
            Array.from(
                document.querySelectorAll(
                    "div, section"
                )
            );


        for (const node of all) {

            if (
                node === workspace
                ||
                workspace.contains(node)
            ) {

                continue;
            }


            const text =
                String(
                    node.textContent
                    || ""
                )
                .replace(/\s+/g, " ")
                .trim()
                .toLowerCase();


            if (
                text.startsWith(
                    "production entry"
                )
                ||
                text.startsWith(
                    "machine loss entry"
                )
                ||
                text.startsWith(
                    "finish current operation"
                )
            ) {

                /*
                 * Only hide a container if it no longer
                 * contains one of the moved live inputs.
                 */
                const containsLive =
                    [
                        inputs.ok,
                        inputs.reject,
                        inputs.hold,
                        inputs.cycleMin,
                        inputs.loadMin,
                        inputs.rejectionReason,
                        inputs.completionRemark,
                        inputs.completeButton
                    ]
                    .some(
                        function(input) {

                            return (
                                input
                                &&
                                node.contains(input)
                            );
                        }
                    );


                if (!containsLive) {

                    node.classList.add(
                        "oee-direct-hidden-old-v3"
                    );
                }
            }
        }


        /*
         * Old loss dropdown UI is no longer relevant.
         */
        const oldLoss =
            document.getElementById(
                "machine-oee-loss-entry-v1"
            );


        if (
            oldLoss
            &&
            !workspace.contains(
                oldLoss
            )
        ) {

            oldLoss.classList.add(
                "oee-direct-hidden-old-v3"
            );
        }


        /*
         * Old completion shell is no longer relevant.
         */
        const oldComplete =
            document.getElementById(
                "machine-oee-complete-v1"
            );


        if (
            oldComplete
            &&
            !workspace.contains(
                oldComplete
            )
        ) {

            oldComplete.classList.add(
                "oee-direct-hidden-old-v3"
            );
        }
    }


    /* ------------------------------------------------------
       COMPLETION CONTEXT
       Available Qty + start time.
       ------------------------------------------------------ */

    /*
     * MACHINE_OEE_COMPLETION_CONTEXT_SHARED_V1
     *
     * A single run completion-context request is shared by
     * all UI consumers.
     *
     * This prevents Direct Entry and the JC detail renderer
     * from requesting the same endpoint independently.
     */
    const machineOeeCompletionContextCacheSharedV1 =
        new Map();


    async function machineOeeGetCompletionContextSharedV1(
        runId
    ) {

        const key =
            String(
                runId
                || ""
            ).trim();


        if (!key) {
            return null;
        }


        if (
            machineOeeCompletionContextCacheSharedV1.has(
                key
            )
        ) {

            return await (
                machineOeeCompletionContextCacheSharedV1.get(
                    key
                )
            );
        }


        const requestPromise =
            (async function() {

                const response =
                    await fetch(
                        "/api/oee-machine/run/"
                        + encodeURIComponent(key)
                        + "/completion-context",
                        {
                            cache:
                                "no-store"
                        }
                    );


                const data =
                    await response.json();


                if (
                    !response.ok
                    ||
                    data.success === false
                ) {

                    throw new Error(
                        data.error
                        ||
                        "Unable to load completion context."
                    );
                }


                return data;

            })();


        machineOeeCompletionContextCacheSharedV1.set(
            key,
            requestPromise
        );


        try {

            return await requestPromise;

        } catch (error) {

            /*
             * Failed requests are not permanently cached.
             * A later genuine retry is therefore allowed.
             */
            machineOeeCompletionContextCacheSharedV1.delete(
                key
            );

            throw error;
        }
    }


    window.machineOeeGetCompletionContextSharedV1 =
        machineOeeGetCompletionContextSharedV1;


    async function directLoadContextV3() {

        const runId =
            directRunIdV3();


        if (!runId) {
            return;
        }


        /*
         * MACHINE_OEE_CONTEXT_CACHE_V35
         *
         * Completion context is stable while the same
         * machine run is active.
         *
         * The Direct Entry MutationObserver may re-run
         * initialization when other UI sections change.
         * That must NOT create another DB/API request.
         */
        const contextStateV35 =
            directLoadContextV3._stateV35
            || {};


        if (
            Number(
                contextStateV35.runId
            ) === Number(runId)
            &&
            (
                contextStateV35.status
                === "loaded"
                ||
                contextStateV35.status
                === "loading"
            )
        ) {

            return;
        }


        if (
            Number(
                contextStateV35.runId
            ) === Number(runId)
            &&
            contextStateV35.status
            === "failed"
            &&
            (
                Date.now()
                -
                Number(
                    contextStateV35.failedAt
                    || 0
                )
            ) < 5000
        ) {

            return;
        }


        directLoadContextV3._stateV35 = {
            runId:
                runId,

            status:
                "loading"
        };


        try {

            const data =
                await machineOeeGetCompletionContextSharedV1(
                    runId
                );


            if (!data) {

                directLoadContextV3._stateV35 = {
                    runId:
                        runId,

                    status:
                        "failed",

                    failedAt:
                        Date.now()
                };


                return;
            }


            directLoadContextV3._stateV35 = {
                runId:
                    runId,

                status:
                    "loaded",

                card:
                    data.card
                    || null
            };


            const qty =
                data.card?.available_qty
                ?? data.card?.job_card_qty
                ?? data.card?.so_qty
                ?? "";


            const qtyInput =
                document.getElementById(
                    "oee-direct-available-qty-v3"
                );


            if (qtyInput) {

                qtyInput.value =
                    qty;
            }


            directUpdateQtyUiV8();


        } catch (_) {

            directLoadContextV3._stateV35 = {
                runId:
                    runId,

                status:
                    "failed",

                failedAt:
                    Date.now()
            };
        }


        const run =
            directRunV3();


        const start =
            document.getElementById(
                "oee-direct-start-time-v3"
            );


        const stop =
            document.getElementById(
                "oee-direct-stop-time-v3"
            );


        if (start && !machineOeeStartTouchedV1) {

            start.value =
                directTimeV3(
                    run?.oee_start_time || start.value
                );
        }


        if (stop) {

            stop.value =
                directTimeV3(
                    run?.oee_end_time
                );
        }

        /* PREV_END_AS_START_REAPPLY_V1 */
        if (typeof machineOeeApplyChainedStartV1 === "function") {
            machineOeeApplyChainedStartV1();

            if (typeof machineOeeApplyCarriedCycleLoadV1 === "function") {
                machineOeeApplyCarriedCycleLoadV1();
            }
        }
    }


    /* ------------------------------------------------------
       LOSS MASTER + CURRENT VALUES
       ------------------------------------------------------ */

    function directLossListFromResponseV3(
        data
    ) {

        if (
            Array.isArray(
                data?.losses
            )
        ) {

            return data.losses;
        }


        if (
            Array.isArray(
                data?.loss_types
            )
        ) {

            return data.loss_types;
        }


        if (
            Array.isArray(
                data?.loss_master
            )
        ) {

            return data.loss_master;
        }


        if (
            Array.isArray(data)
        ) {

            return data;
        }


        return [];
    }


    async function directLoadLossesV3() {

        const context =
            window.NMTG_MACHINE_OEE_CONTEXT
            || {};


        const machineId =
            Number(
                context.machine_id
                || 0
            );


        if (!machineId) {

            throw new Error(
                "Selected machine is not available."
            );
        }


        directEnsureLossPeriodV16();


        const run =
            directRunV3();


        const runId =
            directRunIdV3();


        const shiftSelect =
            document.getElementById(
                "machine-oee-shift-v1"
            );


        const shiftName =
            String(
                run?.shift_name
                || shiftSelect?.value
                || ""
            ).trim();


        const entryDate =
            String(
                document.getElementById(
                    "oee-loss-entry-date-v16"
                )?.value
                || directTodayV16()
            ).trim();


        const loadKey =
            runId
            ?
            (
                "RUN|"
                + String(runId)
            )
            :
            (
                "MACHINE|"
                + String(machineId)
                + "|"
                + (
                    shiftName
                    || "NO_SHIFT"
                )
                + "|"
                + entryDate
            );


        if (
            directLossLoadedRunV3
            === loadKey
            &&
            directLossMasterV3.length
        ) {

            const existingInputs =
                document.querySelectorAll(
                    "#oee-direct-loss-grid-v3 "
                    + ".oee-direct-loss-input-v3"
                );


            if (
                existingInputs.length
                !== 27
            ) {

                directRenderLossGridV3();
            }


            return;
        }


        /*
         * PERFORMANCE_FIX_LOSS_MASTER_V2
         *
         * A1-A27 loss master is static for this page session.
         * directLoadLossesV3 may run again when startup moves
         * from machine/shift context to the restored RUN context.
         *
         * Reuse the already-loaded master instead of requesting
         * /loss-master again. Current run losses are still loaded
         * separately below.
         */
        if (!directLossMasterV3.length) {

            const masterResponse =
                await fetch(
                    "/api/oee-machine/loss-master",
                    {
                        cache:"default"
                    }
                );


            const masterData =
                (
                    typeof machineOeeReadApiResponseV2
                    === "function"
                )
                ?
                await machineOeeReadApiResponseV2(
                    masterResponse,
                    "OEE loss master"
                )
                :
                await masterResponse.json();


            if (
                !masterResponse.ok
                ||
                masterData.success
                === false
            ) {

                throw new Error(
                    masterData.error
                    ||
                    "Unable to load loss master."
                );
            }


            directLossMasterV3 =
                directLossListFromResponseV3(
                    masterData
                );
        }


        directLossRowsV3 =
            [];


        if (runId) {

            const currentResponse =
                await fetch(
                    "/api/oee-machine/run/"
                    + encodeURIComponent(
                        runId
                    )
                    + "/losses",
                    {
                        cache:"no-store"
                    }
                );


            const currentData =
                (
                    typeof machineOeeReadApiResponseV2
                    === "function"
                )
                ?
                await machineOeeReadApiResponseV2(
                    currentResponse,
                    "Run OEE losses"
                )
                :
                await currentResponse.json();


            if (
                !currentResponse.ok
                ||
                currentData.success
                === false
            ) {

                throw new Error(
                    currentData.error
                    ||
                    "Unable to load run losses."
                );
            }


            directLossRowsV3 =
                directLossListFromResponseV3(
                    currentData
                );

        } else if (shiftName) {

            const currentResponse =
                await fetch(
                    "/api/oee-machine/"
                    + "machine-losses/"
                    + encodeURIComponent(
                        machineId
                    )
                    + "?shift_name="
                    + encodeURIComponent(
                        shiftName
                    )
                    + "&entry_date="
                    + encodeURIComponent(
                        entryDate
                    ),
                    {
                        cache:"no-store"
                    }
                );


            const currentData =
                (
                    typeof machineOeeReadApiResponseV2
                    === "function"
                )
                ?
                await machineOeeReadApiResponseV2(
                    currentResponse,
                    "Machine OEE losses"
                )
                :
                await currentResponse.json();


            if (
                !currentResponse.ok
                ||
                currentData.success
                === false
            ) {

                throw new Error(
                    currentData.error
                    ||
                    "Unable to load machine losses."
                );
            }


            directLossRowsV3 =
                directLossListFromResponseV3(
                    currentData
                );
        }


        directLossLoadedRunV3 =
            loadKey;


        directRenderLossGridV3();
    }


        function directLossCodeV3(row) {

        return String(
            row?.loss_code
            || row?.code
            || ""
        ).trim();
    }


    function directLossNameV3(row) {

        return String(
            row?.loss_name
            || row?.name
            || row?.description
            || directLossCodeV3(row)
        ).trim();
    }


    function directLossMinutesV3(code) {

        return directLossRowsV3
            .filter(
                function(row) {

                    return (
                        directLossCodeV3(row)
                        === code
                    );
                }
            )
            .reduce(
                function(total, row) {

                    return (
                        total
                        +
                        directNumberV3(
                            row.loss_minutes
                            ?? row.minutes
                            ?? 0
                        )
                    );
                },
                0
            );
    }


    /* MACHINE_OEE_COMMON_LOSS_UI_V16 */

    function directTodayV16() {

        const now =
            new Date();


        const year =
            String(
                now.getFullYear()
            );


        const month =
            String(
                now.getMonth()
                + 1
            ).padStart(
                2,
                "0"
            );


        const day =
            String(
                now.getDate()
            ).padStart(
                2,
                "0"
            );


        return (
            year
            + "-"
            + month
            + "-"
            + day
        );
    }


    function directLossClockMinutesV16(
        value
    ) {

        const match =
            String(
                value
                || ""
            )
            .trim()
            .match(
                /^(\d{2}):(\d{2})$/
            );


        if (!match) {
            return null;
        }


        const hours =
            Number(
                match[1]
            );


        const minutes =
            Number(
                match[2]
            );


        if (
            !Number.isInteger(
                hours
            )
            ||
            !Number.isInteger(
                minutes
            )
            ||
            hours < 0
            ||
            hours > 23
            ||
            minutes < 0
            ||
            minutes > 59
        ) {

            return null;
        }


        return (
            hours * 60
            + minutes
        );
    }


    function directLossDurationV16(
        startValue,
        stopValue
    ) {

        const start =
            directLossClockMinutesV16(
                startValue
            );


        const stop =
            directLossClockMinutesV16(
                stopValue
            );


        if (
            start === null
            ||
            stop === null
        ) {

            return null;
        }


        let duration =
            stop
            - start;


        if (duration < 0) {

            duration +=
                24 * 60;
        }


        return duration;
    }


    function directLossCurrentTotalV16() {

        return Array.from(
            document.querySelectorAll(
                ".oee-direct-loss-input-v3"
            )
        )
        .reduce(
            function(
                total,
                input
            ) {

                const value =
                    Number(
                        input.value
                        || 0
                    );


                return (
                    total
                    +
                    (
                        Number.isFinite(
                            value
                        )
                        &&
                        value > 0

                        ? value
                        : 0
                    )
                );
            },
            0
        );
    }


    function directEnsureLossPeriodV16() {

        /*
         * Running JC already uses Production Start/Stop.
         * Do not render the separate loss-period block.
         *
         * Keep this block only for no-JC machine-level
         * loss entry, where its Start/End fields are still
         * required by the existing save workflow.
         */
        if (
            directRunIdV3()
        ) {

            const oldBlock =
                document.getElementById(
                    "oee-loss-period-v16"
                );


            if (oldBlock) {
                oldBlock.remove();
            }


            return null;
        }


        const grid =
            document.getElementById(
                "oee-direct-loss-grid-v3"
            );


        if (
            !grid
            ||
            !grid.parentNode
        ) {

            return null;
        }


        let block =
            document.getElementById(
                "oee-loss-period-v16"
            );


        if (block) {

            return block;
        }


        block =
            document.createElement(
                "div"
            );


        block.id =
            "oee-loss-period-v16";


        block.className =
            "oee-loss-period-v16";


        block.innerHTML = `

            <div
                class="oee-loss-period-grid-v16"
            >
                <div
                    class="oee-loss-period-field-v16"
                >

                    <label>
                        Start Time
                    </label>

                    <input
                        id="oee-loss-start-v16"
                        type="time"
                    >

                </div>


                <div
                    class="oee-loss-period-field-v16"
                >

                    <label>
                        End Time
                    </label>

                    <input
                        id="oee-loss-stop-v16"
                        type="time"
                    >

                </div>


            </div>
        `;


        grid.parentNode.insertBefore(
            block,
            grid
        );


        directWireLossPeriodV16();

        directUpdateLossPeriodV16();


        return block;
    }


    function directUpdateLossPeriodV16() {

        /*
         * V17:
         * Duration, Loss Total, Difference and live
         * match text are intentionally not displayed.
         *
         * Backend still performs the time comparison
         * and returns a warning after Save when needed.
         */
        return;
    }


    function directWireLossPeriodV16() {

        const ids = [
            "oee-loss-start-v16",
            "oee-loss-stop-v16"
        ];


        for (const id of ids) {

            const input =
                document.getElementById(
                    id
                );


            if (
                !input
                ||
                input.dataset.wiredV16
                === "1"
            ) {

                continue;
            }


            input.dataset.wiredV16 =
                "1";


            input.addEventListener(
                "input",
                directUpdateLossPeriodV16
            );


            input.addEventListener(
                "change",
                directUpdateLossPeriodV16
            );
        }


        const dateInput =
            document.getElementById(
                "oee-loss-entry-date-v16"
            );


        if (
            dateInput
            &&
            dateInput.dataset.wiredV16
            !== "1"
        ) {

            dateInput.dataset.wiredV16 =
                "1";


            dateInput.addEventListener(
                "change",
                function() {

                    directLossLoadedRunV3 =
                        "";


                    directLoadLossesV3();
                }
            );
        }


        const lossInputs =
            Array.from(
                document.querySelectorAll(
                    ".oee-direct-loss-input-v3"
                )
            );


        for (
            const input
            of lossInputs
        ) {

            if (
                input.dataset.wiredV16
                === "1"
            ) {

                continue;
            }


            input.dataset.wiredV16 =
                "1";


            input.addEventListener(
                "input",
                directUpdateLossPeriodV16
            );


            input.addEventListener(
                "change",
                directUpdateLossPeriodV16
            );
        }
    }


    function directShowLossSaveResultV16(
        data
    ) {

        const feedback =
            document.getElementById(
                "machine-oee-machine-loss-feedback-v13"
            );


        if (!feedback) {
            return;
        }


        if (data?.warning) {

            feedback.style.color =
                "#b45309";


            feedback.textContent =
                "Saved with warning: "
                + String(
                    data.warning
                );


            return;
        }


        feedback.style.color =
            "#15803d";


        feedback.textContent =
            "Machine losses saved successfully.";
    }


    function directResetLossBlockV16() {

        const start =
            document.getElementById(
                "oee-loss-start-v16"
            );


        const stop =
            document.getElementById(
                "oee-loss-stop-v16"
            );


        if (start) {

            start.value =
                "";
        }


        if (stop) {

            stop.value =
                "";
        }


        for (
            const input
            of document.querySelectorAll(
                ".oee-direct-loss-input-v3"
            )
        ) {

            input.value =
                "";   /* LOSS_NO_DEFAULT_ZERO_V1 */
        }


        directUpdateLossPeriodV16();
    }


    function directRenderLossGridV3() {

        const grid =
            document.getElementById(
                "oee-direct-loss-grid-v3"
            );


        if (!grid) {
            return;
        }


        directEnsureLossPeriodV16();


        const sorted =
            directLossMasterV3
            .slice()
            .sort(
                function(
                    a,
                    b
                ) {

                    const aCode =
                        directLossCodeV3(
                            a
                        );


                    const bCode =
                        directLossCodeV3(
                            b
                        );


                    const aNum =
                        Number(
                            aCode.replace(
                                /\D/g,
                                ""
                            )
                            || 0
                        );


                    const bNum =
                        Number(
                            bCode.replace(
                                /\D/g,
                                ""
                            )
                            || 0
                        );


                    return (
                        aNum
                        - bNum
                    );
                }
            );


        grid.innerHTML =
            sorted
            .map(
                function(row) {

                    const code =
                        directLossCodeV3(
                            row
                        );


                    const name =
                        directLossNameV3(
                            row
                        );


                    /* MACHINE_OEE_LOSS_RENDER_MINUTES_V41 */

                    const minutes =
                        directLossMinutesV3(
                            code
                        );


                    const typeId =
                        Number(
                            row.id
                            ||
                            row.loss_type_id
                            ||
                            0
                        );


                    return `

                        <div
                            class="oee-direct-loss-row-v3"
                        >

                            <div
                                class="oee-direct-loss-info-v3"
                            >

                                <span
                                    class="oee-direct-loss-code-v3"
                                >
                                    ${directEscapeV3(
                                        code
                                    )}
                                </span>


                                <span
                                    class="oee-direct-loss-name-v3"
                                >
                                    ${directEscapeV3(
                                        name
                                    )}
                                </span>

                            </div>


                            <div
                                class="oee-direct-loss-input-wrap-v3"
                            >

                                <input
                                    class="oee-direct-loss-input-v3"

                                    type="number"

                                    min="0"
                                    step="0.01"

                                    data-loss-code-v3="${directEscapeV3(
                                        code
                                    )}"

                                    data-loss-type-id-v3="${typeId}"

                                    value="${(directRunIdV3() && Number(minutes) > 0) ? minutes : ""}"
                                >


                                <span
                                    class="oee-direct-loss-unit-v3"
                                >
                                    min
                                </span>

                            </div>

                        </div>
                    `;
                }
            )
            .join("");


        directWireLossPeriodV16();

        directUpdateLossPeriodV16();
    }


    /* ------------------------------------------------------
       SAVE PRODUCTION
       ------------------------------------------------------ */

    async function directSaveProductionV3() {

        const runId =
            directRunIdV3();


        if (!runId) {

            throw new Error(
                "No active machine run."
            );
        }


        const inputs =
            directInputsV3();


        const payload = {

            oee_start_time:
                String(
                    document.getElementById(
                        "oee-direct-start-time-v3"
                    )?.value
                    || ""
                ).trim(),

            oee_end_time:
                String(
                    document.getElementById(
                        "oee-direct-stop-time-v3"
                    )?.value
                    || ""
                ).trim(),

            ok_qty:
                directNumberV3(
                    inputs.ok?.value
                ),

            rejected_qty:
                directNumberV3(
                    inputs.reject?.value
                ),

            hold_qty:
                directNumberV3(
                    inputs.hold?.value
                ),

            cycle_minutes:
                directNumberV3(
                    inputs.cycleMin?.value
                ),

            cycle_seconds:
                directNumberV3(
                    inputs.cycleSec?.value
                ),

            load_unload_minutes:
                directNumberV3(
                    inputs.loadMin?.value
                ),

            load_unload_seconds:
                directNumberV3(
                    inputs.loadSec?.value
                )
        };


        const response =
            await fetch(
                `/api/oee-machine/run/${runId}/production`,
                {
                    method: "POST",

                    headers: {
                        "Content-Type":
                            "application/json"
                    },

                    body:
                        JSON.stringify(
                            payload
                        )
                }
            );


        const data =
            await response.json();


        if (
            !response.ok
            ||
            data.success === false
        ) {

            throw new Error(
                data.error
                || "Production save failed."
            );
        }
    }


    /* ------------------------------------------------------
       SAVE DIRECT LOSS GRID
       ------------------------------------------------------ */

    async function directSaveLossesV3() {

        const context =
            window.NMTG_MACHINE_OEE_CONTEXT
            || {};


        const machineId =
            Number(
                context.machine_id
                || 0
            );


        if (!machineId) {

            throw new Error(
                "Selected machine is not available."
            );
        }


        directEnsureLossPeriodV16();


        const run =
            directRunV3();


        const runId =
            directRunIdV3();


        const shiftSelect =
            document.getElementById(
                "machine-oee-shift-v1"
            );


        const shiftName =
            String(
                run?.shift_name
                || shiftSelect?.value
                || ""
            ).trim();


        if (!shiftName) {

            throw new Error(
                "Please select Shift before saving losses."
            );
        }


        const entryDate =
            String(
                document.getElementById(
                    "oee-loss-entry-date-v16"
                )?.value
                ||
                run?.session_date
                ||
                directTodayV16()
            ).trim();


        const lossStartTime =
            String(
                (
                    runId
                    ?
                    document.getElementById(
                        "oee-direct-start-time-v3"
                    )?.value
                    :
                    document.getElementById(
                        "oee-loss-start-v16"
                    )?.value
                )
                || ""
            ).trim();


        const lossStopTime =
            String(
                (
                    runId
                    ?
                    document.getElementById(
                        "oee-direct-stop-time-v3"
                    )?.value
                    :
                    document.getElementById(
                        "oee-loss-stop-v16"
                    )?.value
                )
                || ""
            ).trim();


        if (
            !lossStartTime
            ||
            !lossStopTime
        ) {

            throw new Error(
                runId
                ?
                "Please enter Production Start Time and Stop Time."
                :
                "Please enter Loss Start Time and Loss End Time."
            );
        }


        const inputs =
            Array.from(
                document.querySelectorAll(
                    ".oee-direct-loss-input-v3"
                )
            );


        if (
            inputs.length !== 27
        ) {

            throw new Error(
                "A1 to A27 Loss Entry is not fully loaded."
            );
        }


        const losses =
            [];


        for (const input of inputs) {

            const code =
                String(
                    input.dataset
                        .lossCodeV3
                    || ""
                ).trim().toUpperCase();


            const raw =
                String(
                    input.value
                    ?? ""
                ).trim();


            const minutes =
                raw === ""
                ? 0
                : Number(
                    raw
                );


            if (
                !/^A([1-9]|1[0-9]|2[0-7])$/
                    .test(
                        code
                    )
            ) {

                throw new Error(
                    "Invalid OEE Loss Code."
                );
            }


            if (
                !Number.isFinite(
                    minutes
                )
                ||
                minutes < 0
            ) {

                throw new Error(
                    code
                    + " loss minutes must be 0 or more."
                );
            }


            losses.push({
                loss_code:
                    code,

                loss_minutes:
                    minutes
            });
        }


        if (
            directLossCurrentTotalV16()
            <= 0
        ) {

            throw new Error(
                "Enter at least one A1-A27 loss before saving."
            );
        }


        let actualOperatorMasterId =
            null;


        try {

            if (
                typeof machineOeeActualOperatorIdV1
                === "function"
            ) {

                actualOperatorMasterId =
                    machineOeeActualOperatorIdV1();
            }

        } catch (_) {

            actualOperatorMasterId =
                null;
        }


        const url =
            runId
            ?
            (
                "/api/oee-machine/run/"
                + encodeURIComponent(
                    runId
                )
                + "/losses"
            )
            :
            (
                "/api/oee-machine/"
                + "machine-losses/"
                + encodeURIComponent(
                    machineId
                )
            );


        const response =
            await fetch(
                url,
                {
                    method:"POST",

                    headers:{
                        "Content-Type":
                            "application/json"
                    },

                    body:
                        JSON.stringify({
                            entry_date:
                                entryDate,

                            shift_name:
                                shiftName,

                            loss_start_time:
                                lossStartTime,

                            loss_stop_time:
                                lossStopTime,

                            operator_master_id:
                                actualOperatorMasterId,

                            losses:
                                losses
                        })
                }
            );


        const data =
            (
                typeof machineOeeReadApiResponseV2
                === "function"
            )
            ?
            await machineOeeReadApiResponseV2(
                response,
                runId
                ?
                "Save Run OEE losses"
                :
                "Save Machine OEE losses"
            )
            :
            await response.json();


        if (
            !response.ok
            ||
            data.success
            === false
        ) {

            throw new Error(
                data.error
                ||
                "OEE loss save failed."
            );
        }


        directLossRowsV3 =
            directLossListFromResponseV3(
                data
            );


        directLossLoadedRunV3 =
            runId
            ?
            (
                "RUN|"
                + String(runId)
            )
            :
            (
                "MACHINE|"
                + String(machineId)
                + "|"
                + shiftName
                + "|"
                + entryDate
            );


        directRenderLossGridV3();


        /*
         * Running JC keeps its saved loss values visible.
         * No-JC mode starts a fresh machine-loss block.
         */
        if (!runId) {

            directResetLossBlockV16();
        }


        directShowLossSaveResultV16(
            data
        );


        return data;
    }


    /*
     * Existing public hooks used by the
     * no-JC Machine Loss card.
     */
    window.machineOeeDirectLoadMachineLossesV13 =
        directLoadLossesV3;


    /* OEE_ACTIVITY_SHARED_NO_JC_SAVE_V91 */

    function activityTimePartsV91(
        value
    ) {

        const text =
            String(
                value
                || ""
            ).trim();


        const match =
            text.match(
                /^(\d{2}):(\d{2}):(\d{2})$/
            );


        if (!match) {

            throw new Error(
                "Time must be in HH:MM:SS format."
            );
        }


        const hour =
            Number(match[1]);

        const minute =
            Number(match[2]);

        const second =
            Number(match[3]);


        if (
            hour > 23
            ||
            minute > 59
            ||
            second > 59
        ) {

            throw new Error(
                "Enter a valid Start Time and Stop Time."
            );
        }


        return {
            hour:
                hour,

            minute:
                minute,

            second:
                second,

            total:
                (
                    hour * 3600
                    +
                    minute * 60
                    +
                    second
                )
        };
    }


    function activityDateTimeV91(
        dateValue,
        timeValue,
        addDay
    ) {

        const dateText =
            String(
                dateValue
                || ""
            ).trim();


        if (
            !/^\d{4}-\d{2}-\d{2}$/
                .test(
                    dateText
                )
        ) {

            throw new Error(
                "Valid activity date is required."
            );
        }


        const parts =
            dateText.split("-")
                .map(Number);


        const time =
            activityTimePartsV91(
                timeValue
            );


        const dt =
            new Date(
                parts[0],
                parts[1] - 1,
                parts[2],
                time.hour,
                time.minute,
                time.second,
                0
            );


        if (addDay) {

            dt.setDate(
                dt.getDate() + 1
            );
        }


        const pad =
            function(value) {

                return String(value)
                    .padStart(
                        2,
                        "0"
                    );
            };


        return (
            dt.getFullYear()
            + "-"
            + pad(
                dt.getMonth() + 1
            )
            + "-"
            + pad(
                dt.getDate()
            )
            + " "
            + pad(
                dt.getHours()
            )
            + ":"
            + pad(
                dt.getMinutes()
            )
            + ":"
            + pad(
                dt.getSeconds()
            )
        );
    }


    async function readActivityApiV91(
        response,
        label
    ) {

        let data = null;


        try {

            data =
                await response.json();

        } catch (_) {

            throw new Error(
                label
                + " returned an invalid response."
            );
        }


        return data;
    }


    async function saveSelectedActivityV91(
        selection
    ) {

        const context =
            window.NMTG_MACHINE_OEE_CONTEXT
            || {};


        const machineId =
            Number(
                context.machine_id
                || 0
            );


        if (!machineId) {

            throw new Error(
                "Selected machine is not available."
            );
        }


        const shiftSelect =
            document.getElementById(
                "machine-oee-shift-v1"
            );


        const shiftName =
            String(
                shiftSelect?.value
                || ""
            ).trim();


        if (!shiftName) {

            throw new Error(
                "Please select Shift first."
            );
        }


        if (
            !Number(
                selection.activity_master_id
                || 0
            )
        ) {

            throw new Error(
                "Please select an activity first."
            );
        }


        if (
            selection.remarks_required
            &&
            !String(
                selection.remarks
                || ""
            ).trim()
        ) {

            throw new Error(
                "Reason is required for Other."
            );
        }


        directEnsureLossPeriodV16();


        const entryDate =
            String(
                document.getElementById(
                    "oee-loss-entry-date-v16"
                )?.value
                ||
                directTodayV16()
            ).trim();


        const startTime =
            String(
                document.getElementById(
                    "oee-loss-start-v16"
                )?.value
                || ""
            ).trim();


        const stopTime =
            String(
                document.getElementById(
                    "oee-loss-stop-v16"
                )?.value
                || ""
            ).trim();


        if (
            !startTime
            ||
            !stopTime
        ) {

            throw new Error(
                "Please enter Loss Start Time and Loss End Time."
            );
        }


        const startParts =
            activityTimePartsV91(
                startTime
            );


        const stopParts =
            activityTimePartsV91(
                stopTime
            );


        const crossesMidnight =
            stopParts.total
            <
            startParts.total;


        const startedAt =
            activityDateTimeV91(
                entryDate,
                startTime,
                false
            );


        const endedAt =
            activityDateTimeV91(
                entryDate,
                stopTime,
                crossesMidnight
            );


        const inputs =
            Array.from(
                document.querySelectorAll(
                    ".oee-direct-loss-input-v3"
                )
            );


        if (
            inputs.length !== 27
        ) {

            throw new Error(
                "A1 to A27 Loss Entry is not fully loaded."
            );
        }


        const losses = [];


        for (const input of inputs) {

            const code =
                String(
                    input.dataset
                        .lossCodeV3
                    || ""
                ).trim().toUpperCase();


            const raw =
                String(
                    input.value
                    ?? ""
                ).trim();


            const minutes =
                raw === ""
                ? 0
                : Number(raw);


            if (
                !/^A([1-9]|1[0-9]|2[0-7])$/
                    .test(
                        code
                    )
            ) {

                throw new Error(
                    "Invalid OEE Loss Code."
                );
            }


            if (
                !Number.isFinite(
                    minutes
                )
                ||
                minutes < 0
            ) {

                throw new Error(
                    code
                    + " loss minutes must be 0 or more."
                );
            }


            losses.push({
                loss_code:
                    code,

                loss_minutes:
                    minutes
            });
        }


        if (
            losses.reduce(
                function(total, item) {

                    return (
                        total
                        +
                        Number(
                            item.loss_minutes
                            || 0
                        )
                    );
                },
                0
            ) <= 0
        ) {

            throw new Error(
                "Enter at least one A1-A27 loss before saving."
            );
        }


        /* OEE_ACTIVITY_OPERATOR_PAYLOAD_V92 */

        let activityOperatorMasterId =
            null;


        try {

            if (
                typeof machineOeeActualOperatorIdV1
                === "function"
            ) {

                activityOperatorMasterId =
                    Number(
                        machineOeeActualOperatorIdV1()
                        || 0
                    );
            }

        } catch (_) {

            activityOperatorMasterId =
                null;
        }


        if (
            !activityOperatorMasterId
        ) {

            throw new Error(
                "Please enter the actual machine operator."
            );
        }


        /*
         * Resolve the same current machine/date/shift
         * session already used by the OEE workspace.
         */
        const workspaceResponse =
            await fetch(
                "/api/oee-machine/workspace",
                {
                    method:
                        "POST",

                    headers: {
                        "Content-Type":
                            "application/json"
                    },

                    body:
                        JSON.stringify({
                            machine_id:
                                machineId,

                            shift_name:
                                shiftName
                        })
                }
            );


        const workspaceData =
            await readActivityApiV91(
                workspaceResponse,
                "Resolve OEE session"
            );


        if (
            !workspaceResponse.ok
            ||
            workspaceData.success
                === false
        ) {

            throw new Error(
                workspaceData.error
                ||
                "Unable to resolve OEE session."
            );
        }


        // 2-table model: no persistent machine_session row.
        // Keep sessionId as 0 Ã¢â‚¬â€ the backend no longer requires it.
        const sessionId = 0;


        /*
         * Start the Tool Room / Development activity.
         */
        const startResponse =
            await fetch(
                "/api/oee-machine/activity-runs/start",
                {
                    method:
                        "POST",

                    headers: {
                        "Content-Type":
                            "application/json"
                    },

                    body:
                        JSON.stringify({
                            session_id:
                                sessionId,

                            machine_id:
                                machineId,

                            activity_master_id:
                                Number(
                                    selection
                                        .activity_master_id
                                ),

                            operator_master_id:
                                activityOperatorMasterId,

                            started_at:
                                startedAt,

                            remarks:
                                String(
                                    selection.remarks
                                    || ""
                                ).trim(),

                            item_name:
                                String(
                                    selection.item_name
                                    || ""
                                ).trim(),

                            item_qty:
                                String(
                                    selection.item_qty
                                    || ""
                                ).trim(),

                            operation_name:
                                String(
                                    selection.operation_name
                                    || ""
                                ).trim()
                        })
                }
            );


        const startData =
            await readActivityApiV91(
                startResponse,
                "Start activity"
            );


        let activityRunId = 0;


        if (
            startResponse.ok
            &&
            startData.success
                !== false
        ) {

            activityRunId =
                Number(
                    startData
                        .activity_run
                        ?.id
                    || 0
                );

        } else if (
            startResponse.status
                === 409
            &&
            startData.running_activity
            &&
            Number(
                startData
                    .running_activity
                    .id
                || 0
            )
            &&
            String(
                startData
                    .running_activity
                    .activity_name
                || ""
            ).trim()
            ===
            String(
                selection.activity_name
                || ""
            ).trim()
        ) {

            /*
             * Safe retry path:
             * reuse the already-running same activity.
             */
            activityRunId =
                Number(
                    startData
                        .running_activity
                        .id
                );

        } else {

            throw new Error(
                startData.error
                ||
                "Unable to start activity."
            );
        }


        if (!activityRunId) {

            throw new Error(
                "Activity run ID was not returned."
            );
        }


         /*
         * Save A1-A27 using the same visible loss grid,
         * but link it to activity_run_id.
         */
        const lossResponse =
            await fetch(
                "/api/oee-machine/activity-run/"
                + encodeURIComponent(
                    activityRunId
                )
                + "/losses",
                {
                    method:
                        "POST",

                    headers: {
                        "Content-Type":
                            "application/json"
                    },

                    body:
                        JSON.stringify({
                            entry_date:
                                entryDate,

                            shift_name:
                                shiftName,

                            loss_start_time:
                                startTime,

                            loss_stop_time:
                                stopTime,

                            losses:
                                losses
                        })
                }
            );


        const lossData =
            await readActivityApiV91(
                lossResponse,
                "Save activity losses"
            );


        if (
            !lossResponse.ok
            ||
            lossData.success
                === false
        ) {

            throw new Error(
                lossData.error
                ||
                "Unable to save activity losses."
            );
        }


        /*
         * Stop/complete the activity after its losses
         * have saved successfully.
         */
        const completeResponse =
            await fetch(
                "/api/oee-machine/activity-runs/complete",
                {
                    method:
                        "POST",

                    headers: {
                        "Content-Type":
                            "application/json"
                    },

                    body:
                        JSON.stringify({
                            activity_run_id:
                                activityRunId,

                            ended_at:
                                endedAt
                        })
                }
            );


        const completeData =
            await readActivityApiV91(
                completeResponse,
                "Complete activity"
            );


        if (
            !completeResponse.ok
            ||
            completeData.success
                === false
        ) {

            throw new Error(
                completeData.error
                ||
                "Unable to complete activity."
            );
        }


        return {
            success:
                true,

            activity_run_id:
                activityRunId,

            activity:
                completeData
                    .activity_run,

            losses:
                lossData
        };
    }


    async function directSaveMachineLossesByModeV91() {

        const selection =
            (
                typeof window
                    .machineOeeGetActivitySelectionV89
                === "function"
            )
            ?
            window
                .machineOeeGetActivitySelectionV89()
            :
            {
                mode:
                    "PRODUCTION"
            };


        const mode =
            String(
                selection.mode
                || "PRODUCTION"
            ).trim().toUpperCase();


        /*
         * Existing Production + no-JC behavior
         * remains completely unchanged.
         */
        if (
            mode === "PRODUCTION"
        ) {

            return await directSaveLossesV3();
        }


        if (
            mode !== "TOOL_ROOM"
            &&
            mode !== "DEVELOPMENT"
        ) {

            throw new Error(
                "Invalid OEE activity mode."
            );
        }


        return await saveSelectedActivityV91(
            selection
        );
    }


    window.machineOeeDirectSaveMachineLossesV13 =
        directSaveMachineLossesByModeV91;


    window.machineOeeDirectResetMachineLossesV13 =
        function() {

            directLossLoadedRunV3 =
                "";
        };


        /*
     * OEE_CORE_COMPLETE_SAVE_V44
     *
     * Complete Job reuses the existing Direct Entry
     * run-linked A1-A27 saver.
     *
     * No second loss-save implementation is created here.
     */
    window.machineOeeSaveCurrentRunLossesCoreV44 =
        async function() {

            const run =
                directRunV3();


            if (
                !run
                ||
                !Number(
                    run.run_id
                    || 0
                )
            ) {

                throw new Error(
                    "No active machine run."
                );
            }


            /*
             * OEE_COMPLETE_LOSSES_GUARD_V44
             *
             * If the operator has entered no loss minutes at all
             * (every A1-A27 field is 0), saving an all-zero loss
             * record is meaningless and the backend rejects it.
             *
             * Skip the save exactly as directSaveAllV3 does.
             * The session OEE recalc still runs via the production
             * save route and will use whatever losses are already
             * stored in oee_machine_loss_events for this session.
             */
            if (
                typeof directLossCurrentTotalV16
                === "function"
                &&
                directLossCurrentTotalV16() <= 0
            ) {
                return;
            }


            return await directSaveLossesV3();
        };


/* ------------------------------------------------------
       SAVE ALL
       ------------------------------------------------------ */

    async function directSaveAllV3() {

        if (directBusyV3) {
            return;
        }


        const button =
            document.getElementById(
                "oee-direct-save-v3"
            );


        const feedback =
            document.getElementById(
                "oee-direct-feedback-v3"
            );


        directBusyV3 =
            true;


        if (button) {

            button.disabled =
                true;
        }


        if (feedback) {

            feedback.style.color =
                "#6b7280";


            feedback.textContent =
                "Saving...";
        }


        try {

            await directSaveProductionV3();

             if (
                directLossCurrentTotalV16()
                > 0
            ) {

                await directSaveLossesV3();
            }


            try {

                if (
                    typeof machineOeeRefreshLiveCalcV1
                    === "function"
                ) {

                    await machineOeeRefreshLiveCalcV1();
                }

            } catch (_) {
            }


            if (feedback) {

                feedback.style.color =
                    "#16833a";


                feedback.innerHTML = `

                    <i
                        class="fa fa-check-circle"
                        aria-hidden="true"
                    ></i>

                    Saved
                `;
            }


            if (
                typeof showToast
                === "function"
            ) {

                showToast(
                    "OEE progress saved successfully.",
                    "success"
                );
            }


        } catch (error) {

            ERP.toast(
                error.message
                || "Save failed.",
                "error"
            );


        } finally {

            directBusyV3 =
                false;


            if (button) {

                button.disabled =
                    false;
            }
        }
    }


    /* ------------------------------------------------------
       QTY COUNTERS V8
       ------------------------------------------------------ */

    function directQtyInputsV8() {

        return [
            document.getElementById(
                "machine-oee-ok-qty-v1"
            ),

            document.getElementById(
                "machine-oee-rejected-qty-v1"
            ),

            document.getElementById(
                "machine-oee-hold-qty-v1"
            )
        ]
        .filter(Boolean);
    }


    function directAvailableQtyV8() {

        return Math.max(
            0,
            Math.floor(
                directNumberV3(
                    document.getElementById(
                        "oee-direct-available-qty-v3"
                    )?.value
                )
            )
        );
    }


    function directQtyTotalV8() {

        return directQtyInputsV8()
            .reduce(
                function(total, input) {

                    return (
                        total
                        +
                        Math.max(
                            0,
                            Math.floor(
                                directNumberV3(
                                    input.value
                                )
                            )
                        )
                    );
                },
                0
            );
    }


    function directUpdateQtyUiV8() {

        const availableInput =
            document.getElementById(
                "oee-direct-available-qty-v3"
            );


        const okInput =
            document.getElementById(
                "machine-oee-ok-qty-v1"
            );


        const rejectedInput =
            document.getElementById(
                "machine-oee-rejected-qty-v1"
            );


        const holdInput =
            document.getElementById(
                "machine-oee-hold-qty-v1"
            );


        if (
            !okInput
            ||
            !rejectedInput
            ||
            !holdInput
        ) {
            return;
        }


        const available =
            Math.max(
                0,
                Math.floor(
                    directNumberV3(
                        availableInput?.value
                    )
                )
            );


        /*
         * Fresh run only:
         * OK Qty defaults to full Available Qty.
         *
         * Existing saved Qty is never overwritten.
         */
        if (
            available > 0
            &&
            availableInput
            &&
            availableInput.dataset
                .autoOkAppliedV10
            !== "1"
        ) {

            const currentOk =
                Math.max(
                    0,
                    Math.floor(
                        directNumberV3(
                            okInput.value
                        )
                    )
                );


            const currentRejected =
                Math.max(
                    0,
                    Math.floor(
                        directNumberV3(
                            rejectedInput.value
                        )
                    )
                );


            const currentHold =
                Math.max(
                    0,
                    Math.floor(
                        directNumberV3(
                            holdInput.value
                        )
                    )
                );


            if (
                currentOk === 0
                &&
                currentRejected === 0
                &&
                currentHold === 0
            ) {

                okInput.value =
                    String(
                        available
                    );
            }


            availableInput.dataset
                .autoOkAppliedV10 =
                "1";
        }


        for (
            const input
            of [
                okInput,
                rejectedInput,
                holdInput
            ]
        ) {

            if (
                input.dataset.lastQtyV10
                === undefined
            ) {

                input.dataset.lastQtyV10 =
                    String(
                        Math.max(
                            0,
                            Math.floor(
                                directNumberV3(
                                    input.value
                                )
                            )
                        )
                    );
            }
        }


        const ok =
            Math.max(
                0,
                Math.floor(
                    directNumberV3(
                        okInput.value
                    )
                )
            );


        const rejected =
            Math.max(
                0,
                Math.floor(
                    directNumberV3(
                        rejectedInput.value
                    )
                )
            );


        const hold =
            Math.max(
                0,
                Math.floor(
                    directNumberV3(
                        holdInput.value
                    )
                )
            );


        const buttons =
            Array.from(
                document.querySelectorAll(
                    ".oee-qty-btn-v8"
                )
            );


        for (const button of buttons) {

            const targetId =
                String(
                    button.dataset.qtyTargetV8
                    || ""
                );


            const delta =
                Number(
                    button.dataset.qtyDeltaV8
                    || 0
                );


            const target =
                document.getElementById(
                    targetId
                );


            if (!target) {
                continue;
            }


            const current =
                Math.max(
                    0,
                    Math.floor(
                        directNumberV3(
                            target.value
                        )
                    )
                );


            if (delta < 0) {

                button.disabled =
                    current <= 0;

                continue;
            }


            if (
                targetId
                === "machine-oee-ok-qty-v1"
            ) {

                const maximumOk =
                    Math.max(
                        available
                        -
                        rejected
                        -
                        hold,
                        0
                    );


                button.disabled =
                    available > 0
                    &&
                    ok >= maximumOk;


                continue;
            }


            if (
                targetId
                === "machine-oee-rejected-qty-v1"
                ||
                targetId
                === "machine-oee-hold-qty-v1"
            ) {

                /*
                 * Reject/Hold is transferred from OK.
                 */
                button.disabled =
                    available > 0
                    &&
                    ok <= 0;
            }
        }


        if (
            typeof machineOeeUpdateReasonRowsV9
            === "function"
        ) {

            machineOeeUpdateReasonRowsV9();
        }
    }


    function directNormalizeQtyInputV8(
        input
    ) {

        if (!input) {
            return;
        }


        const available =
            Math.max(
                0,
                Math.floor(
                    directNumberV3(
                        document.getElementById(
                            "oee-direct-available-qty-v3"
                        )?.value
                    )
                )
            );


        const okInput =
            document.getElementById(
                "machine-oee-ok-qty-v1"
            );


        const rejectedInput =
            document.getElementById(
                "machine-oee-rejected-qty-v1"
            );


        const holdInput =
            document.getElementById(
                "machine-oee-hold-qty-v1"
            );


        if (
            !okInput
            ||
            !rejectedInput
            ||
            !holdInput
        ) {
            return;
        }


        const id =
            String(
                input.id
                || ""
            );


        const previous =
            Math.max(
                0,
                Math.floor(
                    directNumberV3(
                        input.dataset.lastQtyV10
                        ?? input.value
                    )
                )
            );


        let wanted =
            Math.max(
                0,
                Math.floor(
                    directNumberV3(
                        input.value
                    )
                )
            );


        const currentOk =
            Math.max(
                0,
                Math.floor(
                    directNumberV3(
                        okInput.value
                    )
                )
            );


        const currentRejected =
            Math.max(
                0,
                Math.floor(
                    directNumberV3(
                        rejectedInput.value
                    )
                )
            );


        const currentHold =
            Math.max(
                0,
                Math.floor(
                    directNumberV3(
                        holdInput.value
                    )
                )
            );


        /*
         * OK cannot overlap with Reject/Hold.
         */
        if (
            id
            === "machine-oee-ok-qty-v1"
        ) {

            if (available > 0) {

                const maxOk =
                    Math.max(
                        available
                        -
                        currentRejected
                        -
                        currentHold,
                        0
                    );


                wanted =
                    Math.min(
                        wanted,
                        maxOk
                    );
            }


            input.value =
                String(
                    wanted
                );
        }


        /*
         * Rejected/Hold Qty directly transfers
         * quantity from/to OK.
         */
        else if (
            id
            === "machine-oee-rejected-qty-v1"
            ||
            id
            === "machine-oee-hold-qty-v1"
        ) {

            const isRejected =
                id
                === "machine-oee-rejected-qty-v1";


            const otherOutcome =
                isRejected
                    ? currentHold
                    : currentRejected;


            if (available > 0) {

                wanted =
                    Math.min(
                        wanted,
                        Math.max(
                            available
                            -
                            otherOutcome,
                            0
                        )
                    );
            }


            let delta =
                wanted
                -
                previous;


            /*
             * Reject/Hold increase must come
             * from currently available OK Qty.
             */
            if (
                delta > 0
                &&
                delta > currentOk
            ) {

                delta =
                    currentOk;


                wanted =
                    previous
                    +
                    delta;
            }


            const newOk =
                Math.max(
                    currentOk
                    -
                    delta,
                    0
                );


            input.value =
                String(
                    wanted
                );


            okInput.value =
                String(
                    newOk
                );
        }


        /*
         * Save current balanced values as next baseline.
         */
        for (
            const field
            of [
                okInput,
                rejectedInput,
                holdInput
            ]
        ) {

            field.dataset.lastQtyV10 =
                String(
                    Math.max(
                        0,
                        Math.floor(
                            directNumberV3(
                                field.value
                            )
                        )
                    )
                );
        }


        directUpdateQtyUiV8();
    }


    function directAdjustQtyV8(
        targetId,
        delta
    ) {

        const input =
            document.getElementById(
                targetId
            );


        if (!input) {
            return;
        }


        const current =
            Math.max(
                0,
                Math.floor(
                    directNumberV3(
                        input.value
                    )
                )
            );


        input.dataset.lastQtyV10 =
            String(
                current
            );


        input.value =
            String(
                Math.max(
                    0,
                    current
                    +
                    Number(
                        delta
                        || 0
                    )
                )
            );


        directNormalizeQtyInputV8(
            input
        );


        input.dispatchEvent(
            new Event(
                "change",
                {
                    bubbles:true
                }
            )
        );
    }


    function directWireQtyCountersV8() {

        const buttons =
            Array.from(
                document.querySelectorAll(
                    ".oee-qty-btn-v8"
                )
            );


        for (const button of buttons) {

            if (
                button.dataset
                    .qtyWiredV8
                === "1"
            ) {

                continue;
            }


            button.dataset
                .qtyWiredV8 =
                "1";


            button.addEventListener(
                "click",
                function() {

                    directAdjustQtyV8(
                        button.dataset
                            .qtyTargetV8,

                        Number(
                            button.dataset
                                .qtyDeltaV8
                            || 0
                        )
                    );
                }
            );
        }


        for (
            const input
            of directQtyInputsV8()
        ) {

            if (
                input.dataset
                    .qtyWiredV8
                === "1"
            ) {

                continue;
            }


            input.dataset
                .qtyWiredV8 =
                "1";


            input.addEventListener(
                "input",
                function() {

                    directNormalizeQtyInputV8(
                        input
                    );
                }
            );


            input.addEventListener(
                "change",
                function() {

                    directNormalizeQtyInputV8(
                        input
                    );
                }
            );
        }


        directUpdateQtyUiV8();
    }



    /* ======================================================
       MACHINE_OEE_REASON_AND_ACTIVE_LOCK_V9
       ====================================================== */


    function machineOeeReasonOptionsV9(
        type
    ) {

        if (
            type
            === "hold"
        ) {

            return [
                "Awaiting QC decision",
                "Dimension borderline",
                "Fixture issue",
                "Program correction needed",
                "Customer clarification",
                "Rework decision pending",
                "Other"
            ];
        }


        return [
            "Dimensional oversize",
            "Dimensional undersize",
            "Surface finish NG",
            "Thread damage",
            "Concentricity NG",
            "Tool mark",
            "Material defect",
            "Setup error",
            "Other"
        ];
    }


    function machineOeeBuildReasonControlV9(
        type,
        slot,
        oldValue
    ) {

        if (!slot) {
            return;
        }


        const isHold =
            type
            === "hold";


        const selectId =
            isHold
                ? "machine-oee-hold-reason-v9"
                : "machine-oee-rejection-reason-v1";


        const otherId =
            isHold
                ? "machine-oee-hold-other-v9"
                : "machine-oee-rejection-other-v9";


        const placeholder =
            isHold
                ? "Select hold reason"
                : "Select rejection reason";


        const options =
            machineOeeReasonOptionsV9(
                type
            );


        slot.innerHTML =
            "";


        const select =
            document.createElement(
                "select"
            );


        select.id =
            selectId;


        select.className =
            "oee-reason-select-v9";


        const blank =
            document.createElement(
                "option"
            );


        blank.value =
            "";


        blank.textContent =
            placeholder;


        select.appendChild(
            blank
        );


        for (
            const value
            of options
        ) {

            const option =
                document.createElement(
                    "option"
                );


            option.value =
                value;


            option.textContent =
                value;


            select.appendChild(
                option
            );
        }


        const other =
            document.createElement(
                "input"
            );


        other.id =
            otherId;


        other.type =
            "text";


        other.className =
            "oee-reason-other-v9";


        other.placeholder =
            isHold
                ? "Enter other hold reason"
                : "Enter other rejection reason";


        const previous =
            String(
                oldValue
                || ""
            ).trim();


        if (previous) {

            if (
                options.includes(
                    previous
                )
            ) {

                select.value =
                    previous;

            } else {

                select.value =
                    "Other";


                other.value =
                    previous;


                other.style.display =
                    "block";
            }
        }


        select.addEventListener(
            "change",
            function() {

                machineOeeToggleReasonOtherV9(
                    type
                );
            }
        );


        slot.appendChild(
            select
        );


        slot.appendChild(
            other
        );
    }


    function machineOeeEnsureReasonFieldsV9() {

        const host =
            document.getElementById(
                "oee-direct-qty-reasons-v9"
            );


        if (!host) {
            return false;
        }


        /*
         * Existing Rejection Reason field.
         * Move it below the Qty counters and
         * convert the old text input to dropdown.
         */
        const rejectionSlot =
            document.getElementById(
                "oee-direct-rejection-slot-v3"
            );


        if (rejectionSlot) {

            const rejectionField =
                rejectionSlot.closest(
                    ".oee-direct-field-v3"
                );


            if (rejectionField) {

                rejectionField.id =
                    "oee-direct-rejection-field-v9";


                rejectionField.classList.add(
                    "oee-direct-reason-field-v9"
                );


                const label =
                    rejectionField.querySelector(
                        "label"
                    );


                if (label) {

                    label.innerHTML =
                        '<i class="fa fa-times-circle" '
                        +
                        'aria-hidden="true"></i>'
                        +
                        ' Not OK Reason';
                }


                if (
                    rejectionField.parentElement
                    !== host
                ) {

                    host.appendChild(
                        rejectionField
                    );
                }
            }


            const existing =
                document.getElementById(
                    "machine-oee-rejection-reason-v1"
                );


            if (
                !existing
                ||
                existing.tagName
                    .toLowerCase()
                    !== "select"
            ) {

                const oldValue =
                    String(
                        existing?.value
                        || ""
                    ).trim();


                machineOeeBuildReasonControlV9(
                    "rejection",
                    rejectionSlot,
                    oldValue
                );
            }
        }


        /*
         * Hold Reason field.
         */
        let holdField =
            document.getElementById(
                "oee-direct-hold-field-v9"
            );


        if (!holdField) {

            holdField =
                document.createElement(
                    "div"
                );


            holdField.id =
                "oee-direct-hold-field-v9";


            holdField.className =
                "oee-direct-field-v3 "
                +
                "oee-direct-reason-field-v9";


            holdField.innerHTML = `

                <label>

                    <i
                        class="fa fa-pause-circle"
                        aria-hidden="true"
                    ></i>

                    Hold Reason

                </label>


                <div
                    id="oee-direct-hold-slot-v9"
                ></div>
            `;


            host.appendChild(
                holdField
            );


            machineOeeBuildReasonControlV9(
                "hold",
                document.getElementById(
                    "oee-direct-hold-slot-v9"
                ),
                ""
            );
        }


        /*
         * Completion Remark remains full width
         * in the completion section.
         */
        const remarkSlot =
            document.getElementById(
                "oee-direct-remark-slot-v3"
            );


        const remarkField =
            remarkSlot?.closest(
                ".oee-direct-field-v3"
            );


        if (remarkField) {

            remarkField.style.gridColumn =
                "1 / -1";
        }


        return true;
    }


    function machineOeeToggleReasonOtherV9(
        type
    ) {

        const isHold =
            type
            === "hold";


        const select =
            document.getElementById(
                isHold
                    ? "machine-oee-hold-reason-v9"
                    : "machine-oee-rejection-reason-v1"
            );


        const other =
            document.getElementById(
                isHold
                    ? "machine-oee-hold-other-v9"
                    : "machine-oee-rejection-other-v9"
            );


        if (
            !select
            ||
            !other
        ) {
            return;
        }


        const show =
            select.value
            === "Other";


        other.style.display =
            show
                ? "block"
                : "none";


        if (!show) {

            other.value =
                "";
        }
    }


    function machineOeeReasonValueV9(
        type
    ) {

        const isHold =
            type
            === "hold";


        const select =
            document.getElementById(
                isHold
                    ? "machine-oee-hold-reason-v9"
                    : "machine-oee-rejection-reason-v1"
            );


        if (!select) {
            return "";
        }


        const selected =
            String(
                select.value
                || ""
            ).trim();


        if (
            selected
            !== "Other"
        ) {

            return selected;
        }


        const other =
            document.getElementById(
                isHold
                    ? "machine-oee-hold-other-v9"
                    : "machine-oee-rejection-other-v9"
            );


        return String(
            other?.value
            || ""
        ).trim();
    }


    function machineOeeResetReasonV9(
        type
    ) {

        const isHold =
            type
            === "hold";


        const select =
            document.getElementById(
                isHold
                    ? "machine-oee-hold-reason-v9"
                    : "machine-oee-rejection-reason-v1"
            );


        const other =
            document.getElementById(
                isHold
                    ? "machine-oee-hold-other-v9"
                    : "machine-oee-rejection-other-v9"
            );


        if (select) {

            select.value =
                "";
        }


        if (other) {

            other.value =
                "";


            other.style.display =
                "none";
        }
    }


    function machineOeeUpdateReasonRowsV9() {

        if (
            !machineOeeEnsureReasonFieldsV9()
        ) {
            return;
        }


        const rejected =
            Math.max(
                0,
                Number(
                    document.getElementById(
                        "machine-oee-rejected-qty-v1"
                    )?.value
                    || 0
                )
            );


        const hold =
            Math.max(
                0,
                Number(
                    document.getElementById(
                        "machine-oee-hold-qty-v1"
                    )?.value
                    || 0
                )
            );


        const rejectionField =
            document.getElementById(
                "oee-direct-rejection-field-v9"
            );


        const holdField =
            document.getElementById(
                "oee-direct-hold-field-v9"
            );


        const host =
            document.getElementById(
                "oee-direct-qty-reasons-v9"
            );


        if (rejectionField) {

            rejectionField.style.display =
                rejected > 0
                    ? ""
                    : "none";
        }


        if (holdField) {

            holdField.style.display =
                hold > 0
                    ? ""
                    : "none";
        }


        if (
            rejected <= 0
        ) {

            machineOeeResetReasonV9(
                "rejection"
            );
        }


        if (
            hold <= 0
        ) {

            machineOeeResetReasonV9(
                "hold"
            );
        }


        if (host) {

            const visibleCount =
                (
                    rejected > 0
                        ? 1
                        : 0
                )
                +
                (
                    hold > 0
                        ? 1
                        : 0
                );


            host.style.display =
                visibleCount > 0
                    ? "grid"
                    : "none";


            host.classList.toggle(
                "one",
                visibleCount
                === 1
            );
        }
    }


    /*
     * V8 already owns Qty synchronization.
     * Extend it without changing V8 quantity logic.
     */
    const machineOeeQtyUpdateBaseV9 =
        directUpdateQtyUiV8;


    directUpdateQtyUiV8 =
        function directUpdateQtyUiReasonV9() {

            machineOeeQtyUpdateBaseV9();


            machineOeeUpdateReasonRowsV9();
        };


    /*
     * Make sure reason controls are also created
     * when an existing RUNNING JC is resumed.
     */
    window.setTimeout(
        machineOeeUpdateReasonRowsV9,
        350
    );


    window.setTimeout(
        machineOeeUpdateReasonRowsV9,
        800
    );


    /* ------------------------------------------------------
       CLEAR CURRENT MACHINE LOCK MESSAGE
       ------------------------------------------------------ */

    function machineOeeApplyActiveMachineLockV9() {

        const run =
            machineOeePendingRunV1
            ||
            machineOeeActiveRunV1;


        const input =
            document.getElementById(
                "machine-oee-jc-input"
            );


        const button =
            document.getElementById(
                "machine-oee-fetch-btn"
            );


        const resultHost =
            document.getElementById(
                "machine-oee-jc-result-v1"
            );


        if (!run) {

            if (
                input
                &&
                input.dataset
                    .machineLockedV9
            ) {

                if (
                    String(
                        input.value
                        || ""
                    )
                    ===
                    String(
                        input.dataset
                            .machineLockedV9
                        || ""
                    )
                ) {

                    input.value =
                        "";
                }


                delete input.dataset
                    .machineLockedV9;
            }


            if (
                button
                &&
                button.dataset
                    .machineLockedV9
                === "1"
            ) {

                button.innerHTML =
                    '<i class="fa fa-search" '
                    +
                    'aria-hidden="true"></i>'
                    +
                    ' Fetch';


                delete button.dataset
                    .machineLockedV9;
            }


            return;
        }


        const jcNo =
            String(
                run.job_card_no
                || ""
            ).trim();


        if (input) {

            input.value =
                jcNo;


            input.disabled =
                true;


            input.dataset
                .machineLockedV9 =
                jcNo;


            input.title =
                "Complete the current machine job "
                +
                "before entering another Job Card.";
        }


        if (button) {

            button.disabled =
                true;


            button.style.cursor =
                "not-allowed";


            button.style.opacity =
                ".7";


            button.dataset
                .machineLockedV9 =
                "1";


            button.innerHTML =
                '<i class="fa fa-lock" '
                +
                'aria-hidden="true"></i>'
                +
                ' Current Job Running';
        }


        if (!resultHost) {
            return;
        }


        const box =
            resultHost.querySelector(
                ".pending-machine-v1"
            );


        if (!box) {
            return;
        }


        box.classList.add(
            "machine-active-lock-v9"
        );


        const heading =
            box.querySelector(
                "h3"
            );


        if (
            heading
            &&
            heading.textContent.trim()
            !== "Current Machine Job"
        ) {

            heading.innerHTML =
                '<i class="fa fa-lock" '
                +
                'aria-hidden="true"></i>'
                +
                ' Current Machine Job';
        }


        const paragraph =
            box.querySelector(
                "p"
            );


        const context =
            window.NMTG_MACHINE_OEE_CONTEXT
            || {};


        const machineNo =
            String(
                context.machine_no
                || "This machine"
            );


        const message =
            machineNo
            +
            " already has a RUNNING Job Card. "
            +
            "Complete the current operation before "
            +
            "entering the next Job Card.";


        if (
            paragraph
            &&
            paragraph.textContent
                .replace(/\s+/g, " ")
                .trim()
            !== message
        ) {

            paragraph.textContent =
                message;
        }


        const labels =
            Array.from(
                box.querySelectorAll(
                    ".jc-info-v1 span"
                )
            );


        for (
            const label
            of labels
        ) {

            if (
                label.textContent
                    .replace(/\s+/g, " ")
                    .trim()
                === "Previous Shift"
            ) {

                label.textContent =
                    "Shift";
            }
        }
    }


    const machineOeeLockHostV9 =
        document.getElementById(
            "machine-oee-jc-result-v1"
        );


    if (machineOeeLockHostV9) {

        const machineOeeLockObserverV9 =
            new MutationObserver(
                function() {

                    window.setTimeout(
                        machineOeeApplyActiveMachineLockV9,
                        0
                    );
                }
            );


        machineOeeLockObserverV9.observe(
            machineOeeLockHostV9,
            {
                childList:true,
                subtree:true
            }
        );
    }


    window.setTimeout(
        machineOeeApplyActiveMachineLockV9,
        250
    );


    window.setTimeout(
        machineOeeApplyActiveMachineLockV9,
        700
    );


    /* ------------------------------------------------------
       LOSS COLLAPSE
       ------------------------------------------------------ */

    function directToggleLossV3() {

        const grid =
            document.getElementById(
                "oee-direct-loss-grid-v3"
            );


        const button =
            document.getElementById(
                "oee-direct-loss-toggle-v3"
            );


        if (
            !grid
            ||
            !button
        ) {

            return;
        }


        const collapsed =
            grid.classList.toggle(
                "collapsed"
            );


        button.setAttribute(
            "aria-expanded",
            collapsed
                ? "false"
                : "true"
        );


        const chevron =
            button.querySelector(
                ".oee-loss-title-chevron-v62"
            );


        if (chevron) {

            chevron.classList.toggle(
                "fa-chevron-down",
                collapsed
            );


            chevron.classList.toggle(
                "fa-chevron-up",
                !collapsed
            );
        }
    }


    /* ------------------------------------------------------
       FA ICON CLEANUP FOR EXISTING PAGE
       ------------------------------------------------------ */

    function directIconCleanupV3() {

        const elements =
            Array.from(
                document.querySelectorAll(
                    "a, button"
                )
            );


        for (const element of elements) {

            const text =
                String(
                    element.textContent
                    || ""
                )
                .replace(/\s+/g, " ")
                .trim();


            if (
                text.toLowerCase()
                .includes(
                    "back to machine selection"
                )
            ) {

                element.innerHTML = `

                    <i
                        class="fa fa-arrow-left"
                        aria-hidden="true"
                    ></i>

                    <span>
                        Back to Machine Selection
                    </span>
                `;
            }
        }
    }


    /* ------------------------------------------------------
       INIT
       ------------------------------------------------------ */

    let directInitApiBusyV3 =
        false;


    async function directInitV3() {

        const workspace =
            directBuildV3();

        if (typeof machineOeeApplyChainedStartV1 === "function") {
            machineOeeApplyChainedStartV1();

            if (typeof machineOeeApplyCarriedCycleLoadV1 === "function") {
                machineOeeApplyCarriedCycleLoadV1();
            }
        }


        if (!workspace) {
            return;
        }


        /*
         * Current JC is already running.
         * Pre-start Operator Action is no longer relevant.
         */
        const oldOperatorAction =
            document.getElementById(
                "machine-oee-smart-action-v1"
            );


        if (oldOperatorAction) {

            oldOperatorAction.style.display =
                "none";
        }


        directMoveInputsV3();

        directWireQtyCountersV8();

        directUpdateQtyUiV8();

        directHideOldUiV3();

        directIconCleanupV3();


        const save =
            document.getElementById(
                "oee-direct-save-v3"
            );


        if (
            save
            &&
            save.dataset.wiredV3
            !== "1"
        ) {

            save.dataset.wiredV3 =
                "1";


            save.addEventListener(
                "click",
                directSaveAllV3
            );
        }


        const toggle =
            document.getElementById(
                "oee-direct-loss-toggle-v3"
            );


        if (
            toggle
            &&
            toggle.dataset.wiredV3
            !== "1"
        ) {

            toggle.dataset.wiredV3 =
                "1";


            toggle.addEventListener(
                "click",
                directToggleLossV3
            );
        }


        /*
         * PERFORMANCE_FIX_V1
         *
         * directInitV3 is intentionally allowed to run
         * repeatedly for DOM/UI synchronization.
         *
         * However, API initialization must never run
         * concurrently. Multiple MutationObserver/timer
         * triggers previously caused duplicate
         * loss-master, losses and context requests.
         */
        if (directInitApiBusyV3) {
            return;
        }


        directInitApiBusyV3 =
            true;


        try {

            await directLoadContextV3();

            await directLoadLossesV3();

        } finally {

            directInitApiBusyV3 =
                false;
        }
    }


    /* MACHINE_OEE_DIRECT_RUN_BRIDGE_V38 */

    /*
     * Do not rely only on MutationObserver timing.
     *
     * A newly persisted RUNNING JC creates the hidden
     * production source inputs first. Direct Entry must
     * then open immediately and move those controls into
     * the visible Qty / Time / Loss workspace.
     */
    if (
        typeof machineOeeRenderRunningRunV1
        === "function"
    ) {

        const directRunningBaseV38 =
            machineOeeRenderRunningRunV1;


        machineOeeRenderRunningRunV1 =
            function(run) {

                const result =
                    directRunningBaseV38(
                        run
                    );


                window.setTimeout(
                    directInitV3,
                    0
                );


                window.setTimeout(
                    directInitV3,
                    100
                );


                return result;
            };
    }


    /*
     * Same protection for a persisted RUNNING JC
     * restored after browser refresh.
     */
    if (
        typeof machineOeeCheckPendingV1
        === "function"
    ) {

        const directPendingBaseV38 =
            machineOeeCheckPendingV1;


        machineOeeCheckPendingV1 =
            async function() {

                const result =
                    await directPendingBaseV38();


                if (
                    machineOeePendingRunV1
                    &&
                    machineOeePendingRunV1.run_id
                ) {

                    window.setTimeout(
                        directInitV3,
                        0
                    );


                    window.setTimeout(
                        directInitV3,
                        100
                    );
                }


                return result;
            };
    }


    /* ------------------------------------------------------
       DYNAMIC RUN RENDER SUPPORT
       ------------------------------------------------------ */

    const observer =
        new MutationObserver(
            function() {

                window.clearTimeout(
                    directTimerV3
                );


                directTimerV3 =
                    window.setTimeout(
                        directInitV3,
                        100
                    );
            }
        );


    observer.observe(
        document.body,
        {
            childList: true,
            subtree: true
        }
    );


    window.setTimeout(
        directInitV3,
        120
    );


    window.setTimeout(
        directInitV3,
        600
    );


     window.setTimeout(
        directInitV3,
        1400
    );


    window.machineOeeBuildReasonControlV9 =
        machineOeeBuildReasonControlV9;

    window.machineOeeReasonValueV9 =
        machineOeeReasonValueV9;

    window.machineOeeResetReasonV9 =
        machineOeeResetReasonV9;


})();


/* ==========================================================
   MACHINE_OEE_DIRECT_ENTRY_V3_END
   ========================================================== */















/* MACHINE_OEE_MACHINE_LEVEL_LOSSES_V13 */

(function () {

    let machineLossTimerV13 =
        null;


    let machineLossStateV13 =
        "";


    function machineLossHasRunV13() {

        try {

            return Boolean(
                machineOeeActiveRunV1
                ||
                machineOeePendingRunV1
            );

        } catch (_) {

            return false;
        }
    }


    function machineLossShiftV13() {

        return String(
            document.getElementById(
                "machine-oee-shift-v1"
            )?.value
            || ""
        ).trim();
    }


    function machineLossHostV13() {

        return document.getElementById(
            "machine-oee-machine-loss-only-v13"
        );
    }


    function machineLossRemoveHostV13() {

        const host =
            machineLossHostV13();


        if (host) {

            host.remove();
        }
    }


    function machineLossBuildHostV13() {

        if (
            machineLossHasRunV13()
        ) {

            machineLossRemoveHostV13();

            return null;
        }


        let host =
            machineLossHostV13();


        if (host) {

            return host;
        }


        const jcInput =
            document.getElementById(
                "machine-oee-jc-input"
            );


        if (!jcInput) {

            return null;
        }


        const jcCard =
            jcInput.closest(
                ".card"
            );


        if (!jcCard) {

            return null;
        }


        host =
            document.createElement(
                "section"
            );


        host.id =
            "machine-oee-machine-loss-only-v13";


        host.className =
            "oee-machine-loss-only-v13";


        host.innerHTML = `

            <div
                class="oee-direct-section-head-v3"
            >

                <button
                    type="button"
                    id="machine-oee-loss-toggle-v13"
                    class="
                        oee-direct-section-title-v3
                        oee-loss-title-toggle-v62
                    "
                    aria-expanded="true"
                >

                    <i
                        class="fa fa-clock-o"
                        aria-hidden="true"
                    ></i>

                    <span>
                        Losses
                    </span>

                    <i
                        class="
                            fa
                            fa-chevron-up
                            oee-loss-title-chevron-v62
                        "
                        aria-hidden="true"
                    ></i>

                </button>

            </div>


            <div
                id="oee-direct-loss-grid-v3"
            ></div>


            <div
                class="oee-direct-actions-v3"
            >

                <div
                    id="machine-oee-machine-loss-feedback-v13"
                    class="oee-direct-feedback-v3"
                ></div>


                <button
                    type="button"
                    id="machine-oee-machine-loss-save-v13"
                    class="
                        oee-direct-button-v3
                        oee-direct-save-v3
                    "
                >

                    <i
                        class="fa fa-floppy-o"
                        aria-hidden="true"
                    ></i>

                    <span>
                        Save Losses
                    </span>

                </button>

            </div>
        `;


        jcCard.insertAdjacentElement(
            "afterend",
            host
        );


        const toggle =
            document.getElementById(
                "machine-oee-loss-toggle-v13"
            );


        if (toggle) {

            toggle.addEventListener(
                "click",
                function() {

                    const grid =
                        document.getElementById(
                            "oee-direct-loss-grid-v3"
                        );


                    if (!grid) {
                        return;
                    }


                    const collapsed =
                        grid.classList.toggle(
                            "collapsed"
                        );


                    toggle.setAttribute(
                        "aria-expanded",
                        collapsed
                            ? "false"
                            : "true"
                    );


                    const chevron =
                        toggle.querySelector(
                            ".oee-loss-title-chevron-v62"
                        );


                    if (chevron) {

                        chevron.classList.toggle(
                            "fa-chevron-down",
                            collapsed
                        );

                        chevron.classList.toggle(
                            "fa-chevron-up",
                            !collapsed
                        );
                    }
                }
            );
        }


        const saveButton =
            document.getElementById(
                "machine-oee-machine-loss-save-v13"
            );


        if (saveButton) {

            saveButton.addEventListener(
                "click",
                machineLossSaveV13
            );
        }


        return host;
    }


    async function machineLossLoadV13() {

        const host =
            machineLossBuildHostV13();


        if (!host) {
            return;
        }


        const feedback =
            document.getElementById(
                "machine-oee-machine-loss-feedback-v13"
            );


        if (
            typeof window
                .machineOeeDirectLoadMachineLossesV13
            !== "function"
        ) {

            if (feedback) {

                feedback.style.color =
                    "#b42318";


                feedback.textContent =
                    "Loss module is not ready.";
            }

            return;
        }


        if (feedback) {

            feedback.style.color =
                "#6b7280";


            feedback.textContent =
                machineLossShiftV13()
                ? "Loading..."
                : "Select Shift to save losses.";
        }


        try {

            await window
                .machineOeeDirectLoadMachineLossesV13();


            if (feedback) {

                feedback.style.color =
                    "#6b7280";


                feedback.textContent =
                    machineLossShiftV13()
                    ?
                    "Machine-level loss entry ready."
                    :
                    "Select Shift to save losses.";
            }

        } catch (error) {

            ERP.toast(
                error.message
                || "Unable to load machine losses.",
                "error"
            );
        }
    }


    async function machineLossSaveV13() {

        const button =
            document.getElementById(
                "machine-oee-machine-loss-save-v13"
            );


        const feedback =
            document.getElementById(
                "machine-oee-machine-loss-feedback-v13"
            );


        if (!machineLossShiftV13()) {

            if (feedback) {

                ERP.toast("Please select Shift first.", "warn");
            }

            return;
        }


        if (
            typeof window
                .machineOeeDirectSaveMachineLossesV13
            !== "function"
        ) {

            return;
        }


        if (button) {

            button.disabled =
                true;
        }


        if (feedback) {

            feedback.style.color =
                "#6b7280";


            feedback.textContent =
                "Saving...";
        }


        try {

            await window
                .machineOeeDirectSaveMachineLossesV13();


            const saveMessageV6 =
                "Machine losses saved successfully.";


            /* OEE_NO_JC_LOSS_TOAST_V52 */

            if (
                typeof showToast
                === "function"
            ) {

                showToast(
                    saveMessageV6,
                    "success"
                );
            }


            if (feedback) {

                feedback.style.color =
                    "#16833a";

                feedback.textContent =
                    saveMessageV6;
            }


            /*
             * MACHINE_SHIFT_CAPACITY_ACTIVITY_UI_V94
             *
             * Tool Room / Development has now been
             * completed in the database.
             *
             * Refresh the same Shift Used / Remaining
             * header used by Production.
             */
            if (
                typeof window
                    .machineOeeRefreshShiftCapacityV71
                === "function"
            ) {

                try {

                    await window
                        .machineOeeRefreshShiftCapacityV71();

                } catch (_) {

                    /*
                     * Display refresh must never make
                     * a successfully saved activity fail.
                     */
                }
            }


        } catch (error) {

            ERP.toast(
                error.message
                || "Unable to save machine losses.",
                "error"
            );


        } finally {

            if (button) {

                button.disabled =
                    false;
            }
        }
    }


    function machineLossSyncV13() {

        const hasRun =
            machineLossHasRunV13();


        const state =
            hasRun
            ? "RUN"
            : "IDLE";


        if (hasRun) {

            machineLossRemoveHostV13();


            machineLossStateV13 =
                state;


            return;
        }


        const hadHost =
            Boolean(
                machineLossHostV13()
            );


        const host =
            machineLossBuildHostV13();


        if (
            host
            &&
            (
                !hadHost
                ||
                machineLossStateV13
                    !== state
            )
        ) {

            window.setTimeout(
                machineLossLoadV13,
                30
            );
        }


        machineLossStateV13 =
            state;
    }


    const shiftSelect =
        document.getElementById(
            "machine-oee-shift-v1"
        );


    if (shiftSelect) {

        shiftSelect.addEventListener(
            "change",
            function() {

                if (
                    typeof window
                        .machineOeeDirectResetMachineLossesV13
                    === "function"
                ) {

                    window
                        .machineOeeDirectResetMachineLossesV13();
                }


                if (
                    machineLossHasRunV13()
                ) {

                    /*
                     * During a RUN, the existing Direct V3
                     * workspace owns the visible Loss section.
                     *
                     * Its patched loader uses run.shift_name,
                     * so the active JC stays tied to its
                     * original Shift.
                     */
                    return;
                }


                window.setTimeout(
                    machineLossLoadV13,
                    30
                );
            }
        );
    }


    const observer =
        new MutationObserver(
            function() {

                window.clearTimeout(
                    machineLossTimerV13
                );


                machineLossTimerV13 =
                    window.setTimeout(
                        machineLossSyncV13,
                        80
                    );
            }
        );


    observer.observe(
        document.body,
        {
            childList: true,
            subtree: true
        }
    );


    window.setTimeout(
        machineLossSyncV13,
        160
    );


    window.setTimeout(
        machineLossSyncV13,
        700
    );

})();

/* MACHINE_OEE_MACHINE_LEVEL_LOSSES_V13_END */



/* MACHINE_OEE_HMS_CUSTOM_V20 */

(function () {

    function machineOeeHmsPrefixValidV20(
        digits
    ) {

        const value =
            String(
                digits || ""
            );


        if (!value) {
            return true;
        }


        if (
            value.length >= 1
            && Number(value[0]) > 2
        ) {
            return false;
        }


        if (
            value.length >= 2
            && Number(
                value.slice(0, 2)
            ) > 23
        ) {
            return false;
        }


        if (
            value.length >= 3
            && Number(value[2]) > 5
        ) {
            return false;
        }


        if (
            value.length >= 5
            && Number(value[4]) > 5
        ) {
            return false;
        }


        return true;
    }


    function machineOeeHmsFormatDigitsV20(
        digits
    ) {

        const value =
            String(
                digits || ""
            )
            .replace(/\D/g, "")
            .slice(0, 6);


        if (value.length === 0) {
            return "";
        }


        if (value.length < 2) {
            return value;
        }


        if (value.length === 2) {

            return (
                value
                + ":"
            );
        }


        if (value.length < 4) {

            return (
                value.slice(0, 2)
                + ":"
                + value.slice(2)
            );
        }


        if (value.length === 4) {

            return (
                value.slice(0, 2)
                + ":"
                + value.slice(2, 4)
                + ":"
            );
        }


        return (
            value.slice(0, 2)
            + ":"
            + value.slice(2, 4)
            + ":"
            + value.slice(4, 6)
        );
    }


    function machineOeeHmsDigitsV20(
        value
    ) {

        return String(
            value || ""
        )
        .replace(/\D/g, "")
        .slice(0, 6);
    }


    function machineOeeMoveCaretEndV20(
        input
    ) {

        window.requestAnimationFrame(
            function () {

                try {

                    const end =
                        input.value.length;


                    input.setSelectionRange(
                        end,
                        end
                    );

                } catch (_) {

                    return;
                }
            }
        );
    }


    function machineOeeWireHmsV20(
        input
    ) {

        if (!input) {
            return;
        }


        if (
            input.dataset.hmsV20Wired
            === "1"
        ) {
            return;
        }


        input.dataset.hmsV20Wired =
            "1";


        const existingValue =
            String(
                input.value || ""
            ).trim();


        /*
         * Change native time control into normal text
         * so browser --:--:-- is removed.
         */
        input.type =
            "text";


        input.placeholder =
            "HH:MM:SS";


        input.maxLength =
            8;


        input.setAttribute(
            "inputmode",
            "numeric"
        );


        input.setAttribute(
            "autocomplete",
            "off"
        );


        input.setAttribute(
            "spellcheck",
            "false"
        );


        if (existingValue) {

            const normalized =
                machineOeeNormalizeHmsV18(
                    existingValue
                );


            input.value =
                normalized;
        }


        input.dataset.hmsV20Digits =
            machineOeeHmsDigitsV20(
                input.value
            );


        /*
         * Main typing behavior:
         *
         * 08 -> 08:
         * 0830 -> 08:30:
         * 083015 -> 08:30:15
         */
        input.addEventListener(
            "input",
            function () {

                const digits =
                    machineOeeHmsDigitsV20(
                        input.value
                    );


                if (
                    !machineOeeHmsPrefixValidV20(
                        digits
                    )
                ) {

                    input.value =
                        machineOeeHmsFormatDigitsV20(
                            input.dataset.hmsV20Digits
                            || ""
                        );


                    machineOeeMoveCaretEndV20(
                        input
                    );


                    return;
                }


                input.dataset.hmsV20Digits =
                    digits;


                input.value =
                    machineOeeHmsFormatDigitsV20(
                        digits
                    );


                machineOeeMoveCaretEndV20(
                    input
                );
            }
        );


        /*
         * Backspace from an empty MM or SS section
         * moves naturally into the previous section.
         */
        input.addEventListener(
            "keydown",
            function (event) {

                if (
                    event.key !== "Backspace"
                    ||
                    input.selectionStart
                        !== input.selectionEnd
                ) {
                    return;
                }


                const caret =
                    Number(
                        input.selectionStart
                        || 0
                    );


                if (
                    caret !== 3
                    &&
                    caret !== 6
                ) {
                    return;
                }


                if (
                    input.value[
                        caret - 1
                    ] !== ":"
                ) {
                    return;
                }


                event.preventDefault();


                let digits =
                    machineOeeHmsDigitsV20(
                        input.value
                    );


                const digitIndex =
                    caret === 3
                    ? 1
                    : 3;


                digits =
                    digits.slice(
                        0,
                        digitIndex
                    )
                    +
                    digits.slice(
                        digitIndex + 1
                    );


                input.dataset.hmsV20Digits =
                    digits;


                input.value =
                    machineOeeHmsFormatDigitsV20(
                        digits
                    );


                machineOeeMoveCaretEndV20(
                    input
                );
            }
        );


        const normalizeComplete =
            function () {

                const digits =
                    machineOeeHmsDigitsV20(
                        input.value
                    );


                if (!digits) {
                    return;
                }


                if (
                    digits.length !== 6
                    ||
                    !machineOeeHmsPrefixValidV20(
                        digits
                    )
                ) {
                    return;
                }


                input.value =
                    machineOeeNormalizeHmsV18(
                        machineOeeHmsFormatDigitsV20(
                            digits
                        )
                    );


                input.dataset.hmsV20Digits =
                    digits;
            };


        input.addEventListener(
            "change",
            normalizeComplete
        );


        input.addEventListener(
            "blur",
            normalizeComplete
        );
    }


    function machineOeeApplyHmsV20(
        root
    ) {

        const inputs =
            [];


        if (
            root
            &&
            root.matches
            &&
            root.matches(
                'input[type="time"]'
            )
        ) {

            inputs.push(
                root
            );
        }


        if (
            root
            &&
            root.querySelectorAll
        ) {

            inputs.push(
                ...root.querySelectorAll(
                    'input[type="time"]'
                )
            );
        }


        for (
            const input
            of inputs
        ) {

            machineOeeWireHmsV20(
                input
            );
        }
    }


    /*
     * Existing time fields.
     */
    machineOeeApplyHmsV20(
        document
    );


    document.addEventListener(
        "DOMContentLoaded",
        function () {

            machineOeeApplyHmsV20(
                document
            );
        }
    );


    /*
     * Time fields created later by the OEE UI,
     * including the machine loss Start/End fields.
     */
    const observer =
        new MutationObserver(
            function (
                mutations
            ) {

                for (
                    const mutation
                    of mutations
                ) {

                    for (
                        const node
                        of mutation.addedNodes
                    ) {

                        if (
                            node
                            &&
                            node.nodeType === 1
                        ) {

                            machineOeeApplyHmsV20(
                                node
                            );
                        }
                    }
                }
            }
        );


    observer.observe(
        document.documentElement,
        {
            childList: true,
            subtree: true
        }
    );

})();



/* MACHINE_OEE_JC_FETCH_MODE_LOCK_V26 */

(function () {

    let machineOeeModeMessageShownV26 =
        false;


    function machineOeeNoJcStartV26() {

        return document.getElementById(
            "oee-loss-start-v16"
        );
    }


    function machineOeeNoJcEndV26() {

        return document.getElementById(
            "oee-loss-stop-v16"
        );
    }


    function machineOeeJcInputV26() {

        return document.getElementById(
            "machine-oee-jc-input"
        );
    }


    function machineOeeFetchButtonV26() {

        return document.getElementById(
            "machine-oee-fetch-btn"
        );
    }


    function machineOeeHasNoJcTimeV26() {

        const start =
            String(
                machineOeeNoJcStartV26()
                    ?.value
                || ""
            ).trim();


        const end =
            String(
                machineOeeNoJcEndV26()
                    ?.value
                || ""
            ).trim();


        return Boolean(
            start
            ||
            end
        );
    }


    function machineOeeHasJcModeV26() {

        const jcInput =
            machineOeeJcInputV26();


        const entered =
            String(
                jcInput?.value
                || ""
            ).trim();


        const active =
            Boolean(
                machineOeeActiveRunV1
                ?.run_id
            );


        const pending =
            Boolean(
                machineOeePendingRunV1
                ?.run_id
            );


        const fetched =
            Boolean(
                machineOeeCurrentFetchedJcV1
            );


        return Boolean(
            entered
            ||
            fetched
            ||
            active
            ||
            pending
        );
    }


    function machineOeeSetLossTimeDisabledV26(
        disabled
    ) {

        const inputs = [
            machineOeeNoJcStartV26(),
            machineOeeNoJcEndV26()
        ];


        for (const input of inputs) {

            if (!input) {
                continue;
            }


            input.disabled =
                Boolean(
                    disabled
                );


            input.style.opacity =
                disabled
                ? ".55"
                : "1";


            input.style.cursor =
                disabled
                ? "not-allowed"
                : "";
        }
    }


    function machineOeeSetJcDisabledV26(
        disabled
    ) {

        const input =
            machineOeeJcInputV26();


        const button =
            machineOeeFetchButtonV26();


        /*
         * A RUNNING/PENDING JC already has its own
         * existing machine lock. Do not override it.
         */
        const machineLocked =
            Boolean(
                machineOeeActiveRunV1
                    ?.run_id
                ||
                machineOeePendingRunV1
                    ?.run_id
            );


        const finalDisabled =
            Boolean(
                disabled
                ||
                machineLocked
            );


        if (input) {

            input.disabled =
                finalDisabled;


            input.style.opacity =
                finalDisabled
                ? ".65"
                : "1";
        }


        if (button) {

            button.disabled =
                finalDisabled;


            button.style.opacity =
                finalDisabled
                ? ".55"
                : "1";


            button.style.cursor =
                finalDisabled
                ? "not-allowed"
                : "pointer";
        }
    }


    function machineOeeApplyEntryModeV26() {

        const hasNoJcTime =
            machineOeeHasNoJcTimeV26();


        const hasJcMode =
            machineOeeHasJcModeV26();


        /*
         * RULE 1:
         * JC selected / typed / running
         * -> no-JC Start/End unavailable.
         */
        if (hasJcMode) {

            machineOeeSetLossTimeDisabledV26(
                true
            );


            machineOeeSetJcDisabledV26(
                false
            );


            return;
        }


        /*
         * RULE 2:
         * No-JC Start/End entered
         * -> JC entry unavailable.
         */
        if (hasNoJcTime) {

            machineOeeSetLossTimeDisabledV26(
                false
            );


            machineOeeSetJcDisabledV26(
                true
            );


            return;
        }


        /*
         * Neither mode started.
         * Operator may choose either path.
         */
        machineOeeSetLossTimeDisabledV26(
            false
        );


        machineOeeSetJcDisabledV26(
            false
        );
    }


    /* -----------------------------------------------------
     * FEATURE 1:
     * FIX FETCH BUTTON USING OLD FUNCTION REFERENCE
     * ----------------------------------------------------- */

    const fetchButton =
        machineOeeFetchButtonV26();


    if (fetchButton) {

        /*
         * Original listener was registered before
         * machineOeeFetchJcV1 was enhanced.
         *
         * Remove that captured old function.
         */
        if (
            typeof machineOeeFetchJcBaseStartV1
            === "function"
        ) {

            fetchButton.removeEventListener(
                "click",
                machineOeeFetchJcBaseStartV1
            );
        }


        const latestFetchHandlerV26 =
            async function(event) {

                event?.preventDefault();


                if (
                    machineOeeHasNoJcTimeV26()
                ) {

                    return;
                }


                await machineOeeFetchJcV1();


                /*
                 * Apply immediately after fetch so JC
                 * details/start controls appear without
                 * requiring a page refresh.
                 */
                machineOeeApplyEntryModeV26();
            };


        fetchButton.addEventListener(
            "click",
            latestFetchHandlerV26
        );
    }


    /* -----------------------------------------------------
     * FEATURE 2:
     * JC vs NO-JC TIME EXCLUSIVE ENTRY
     * ----------------------------------------------------- */

    const jcInput =
        machineOeeJcInputV26();


    if (jcInput) {

        jcInput.addEventListener(
            "input",
            function() {

                /*
                 * If operator clears a JC before starting it,
                 * release fetched-JC mode as well.
                 */
                if (
                    !String(
                        jcInput.value
                        || ""
                    ).trim()
                    &&
                    !machineOeeActiveRunV1
                        ?.run_id
                    &&
                    !machineOeePendingRunV1
                        ?.run_id
                ) {

                    machineOeeCurrentFetchedJcV1 =
                        null;
                }


                machineOeeApplyEntryModeV26();
            }
        );
    }


    for (
        const input
        of [
            machineOeeNoJcStartV26(),
            machineOeeNoJcEndV26()
        ]
    ) {

        if (!input) {
            continue;
        }


        const updateMode =
            function() {

                machineOeeApplyEntryModeV26();
            };


        input.addEventListener(
            "input",
            updateMode
        );


        input.addEventListener(
            "change",
            updateMode
        );


        input.addEventListener(
            "blur",
            updateMode
        );
    }


    /* -----------------------------------------------------
     * KEEP LOCK CORRECT AFTER JC FETCH / START / RESUME
     * ----------------------------------------------------- */

    if (
        typeof machineOeeRenderRunningRunV1
        === "function"
    ) {

        const renderRunningBaseV26 =
            machineOeeRenderRunningRunV1;


        machineOeeRenderRunningRunV1 =
            function(run) {

                const result =
                    renderRunningBaseV26(
                        run
                    );


                machineOeeApplyEntryModeV26();


                return result;
            };
    }


    if (
        typeof machineOeeCheckPendingV1
        === "function"
    ) {

        const pendingBaseV26 =
            machineOeeCheckPendingV1;


        machineOeeCheckPendingV1 =
            async function() {

                const result =
                    await pendingBaseV26();


                machineOeeApplyEntryModeV26();


                return result;
            };
    }


    /*
     * Initial page state.
     */
    window.setTimeout(
        machineOeeApplyEntryModeV26,
        300
    );


    window.machineOeeApplyEntryModeV26 =
        machineOeeApplyEntryModeV26;

})();



/* MACHINE_OEE_INLINE_MACHINE_SWITCH_V27 */

(function () {

    function machineOeeEscapeMachineV27(
        value
    ) {

        return String(
            value === null
            ||
            value === undefined
                ? ""
                : value
        )
        .replaceAll(
            "&",
            "&amp;"
        )
        .replaceAll(
            "<",
            "&lt;"
        )
        .replaceAll(
            ">",
            "&gt;"
        )
        .replaceAll(
            '"',
            "&quot;"
        )
        .replaceAll(
            "'",
            "&#039;"
        );
    }


    function machineOeeMachineHostV27() {

        let host =
            document.getElementById(
                "oee-machine-switcher-v27"
            );


        if (host) {

            return host;
        }


        const topbar =
            document.querySelector(
                ".oee-topbar"
            );


        if (!topbar) {

            return null;
        }


        host =
            document.createElement(
                "section"
            );


        host.id =
            "oee-machine-switcher-v27";


        host.className =
            "oee-machine-switcher-v27";


        topbar.insertAdjacentElement(
            "afterend",
            host
        );


        return host;
    }


    function machineOeeSwitchV27(
        machineId
    ) {

        const context =
            window.NMTG_MACHINE_OEE_CONTEXT
            || {};


        const targetId =
            Number(
                machineId
                || 0
            );


        const currentId =
            Number(
                context.machine_id
                || 0
            );


        if (
            !targetId
            ||
            targetId === currentId
        ) {

            return;
        }


        const buttons =
            document.querySelectorAll(
                ".oee-machine-btn-v27"
            );


        for (
            const button
            of buttons
        ) {

            button.disabled =
                true;


            button.classList.add(
                "loading"
            );
        }


        /*
         * Same Machine OEE workspace route.
         *
         * We are NOT returning to Page 3 /
         * Machine Selection first.
         *
         * Backend still validates that this
         * machine belongs to the Zone login.
         */
        window.location.assign(
            "/oee-machine/operator?machine_id="
            + encodeURIComponent(
                targetId
            )
        );
    }


    async function machineOeeLoadMachinesV27() {

        const context =
            window.NMTG_MACHINE_OEE_CONTEXT
            || {};


        /*
         * This inline selector is intended for
         * the shared Zone OEE workstation.
         */
        if (
            !context.is_zone_login
        ) {

            return;
        }


        const host =
            machineOeeMachineHostV27();


        if (!host) {

            return;
        }


        host.innerHTML = `

            <div
                class="oee-machine-switcher-head-v27"
            >

                <div
                    class="oee-machine-switcher-title-v27"
                >

                    <i
                        class="fa fa-cogs"
                        aria-hidden="true"
                    ></i>

                    <span>
                        Zone Machines
                    </span>

                </div>

            </div>


            <div
                style="
                    color:#64748b;
                    font-size:10px;
                "
            >

                Loading machines...

            </div>
        `;


        try {

            const response =
                await fetch(
                    "/api/oee-machine/zone-workspace",
                    {
                        cache:
                            "no-store"
                    }
                );


            const data =
                (
                    typeof machineOeeReadApiResponseV2
                    === "function"
                )
                ?
                await machineOeeReadApiResponseV2(
                    response,
                    "Zone machine list"
                )
                :
                await response.json();


            if (
                !response.ok
                ||
                data.success === false
            ) {

                throw new Error(
                    data.error
                    ||
                    "Unable to load Zone machines."
                );
            }


            const machines =
                Array.isArray(
                    data.machines
                )
                ?
                data.machines
                :
                [];


            const currentId =
                Number(
                    context.machine_id
                    || 0
                );


            host.innerHTML = `

                <div
                    class="oee-machine-switcher-head-v27"
                >

                    <div
                        class="oee-machine-switcher-title-v27"
                    >

                        <i
                            class="fa fa-cogs"
                            aria-hidden="true"
                        ></i>

                        <span>
                            Machines
                        </span>

                    </div>


                    <div
                        class="oee-machine-switcher-zone-v27"
                    >

                        Zone
                        ${machineOeeEscapeMachineV27(
                            data.zone
                            || context.zone
                            || "-"
                        )}

                        &nbsp;|&nbsp;

                        ${machines.length}
                        Machine(s)

                    </div>

                </div>


                <div
                    id="oee-machine-switcher-list-v27"

                    class="oee-machine-switcher-list-v27"
                ></div>
            `;


            const list =
                document.getElementById(
                    "oee-machine-switcher-list-v27"
                );


            if (!list) {

                return;
            }


            for (
                const machine
                of machines
            ) {

                const id =
                    Number(
                        machine.id
                        || 0
                    );


                if (!id) {

                    continue;
                }


                const button =
                    document.createElement(
                        "button"
                    );


                button.type =
                    "button";


                button.className =
                    "oee-machine-btn-v27";


                if (
                    id === currentId
                ) {

                    button.classList.add(
                        "active"
                    );
                }


                button.title =
                    String(
                        machine.machine_no
                        || ""
                    )
                    + " - "
                    + String(
                        machine.machine_name
                        || ""
                    );


                button.innerHTML = `

                    <span
                        class="oee-machine-btn-no-v27"
                    >
                        ${machineOeeEscapeMachineV27(
                            machine.machine_no
                            || ""
                        )}
                    </span>


                    <span
                        class="oee-machine-btn-name-v27"
                    >
                        ${machineOeeEscapeMachineV27(
                            machine.machine_name
                            || ""
                        )}
                    </span>
                `;


                if (
                    id !== currentId
                ) {

                    button.addEventListener(
                        "click",
                        function() {

                            machineOeeSwitchV27(
                                id
                            );
                        }
                    );
                }


                list.appendChild(
                    button
                );
            }


        } catch (error) {

            ERP.toast(
                error.message
                || "Unable to load Zone machines.",
                "error"
            );
        }
    }


    window.machineOeeSwitchV27 =
        machineOeeSwitchV27;


    window.setTimeout(
        machineOeeLoadMachinesV27,
        250
    );

})();



/* MACHINE_OEE_RUNNING_UI_REPAIR_V29 */

(function () {

    function machineOeeRunningRunV29() {

        try {

            return (
                machineOeeActiveRunV1
                ||
                machineOeePendingRunV1
                ||
                null
            );

        } catch (_) {

            return null;
        }
    }


    function machineOeeRepairRunningUiV29() {

        const run =
            machineOeeRunningRunV29();


        if (
            !run
            ||
            !run.run_id
        ) {

            return;
        }


        /*
         * A RUNNING JC must always have its
         * Production Entry available.
         */
        let production =
            document.getElementById(
                "machine-oee-production-entry-v1"
            );


        if (
            !production
            &&
            typeof machineOeeRenderProductionEntryV1
                === "function"
        ) {

            machineOeeRenderProductionEntryV1(
                run
            );


            production =
                document.getElementById(
                    "machine-oee-production-entry-v1"
                );
        }


        if (production) {

            production.hidden = true;


            production.style.display = "none";
        }


        /*
         * The smart-action layer must not show
         * Start Job once the machine run exists.
         */
        const actionButton =
            document.getElementById(
                "machine-oee-smart-action-btn-v1"
            );


        if (actionButton) {

            actionButton.disabled =
                true;


            actionButton.textContent =
                "Current Job Running";


            actionButton.style.cursor =
                "default";


            actionButton.style.opacity =
                ".75";
        }


        /*
         * Re-apply JC/no-JC entry locking.
         *
         * In JC mode the separate machine-loss
         * Start/End period stays disabled.
         */
        if (
            typeof machineOeeApplyEntryModeV26
            === "function"
        ) {

            machineOeeApplyEntryModeV26();
        }
    }


    /*
     * Repair immediately whenever a new run
     * is rendered.
     */
    if (
        typeof machineOeeRenderRunningRunV1
        === "function"
    ) {

        const baseRenderV29 =
            machineOeeRenderRunningRunV1;


        machineOeeRenderRunningRunV1 =
            function(run) {

                const result =
                    baseRenderV29(
                        run
                    );


                window.setTimeout(
                    machineOeeRepairRunningUiV29,
                    20
                );


                window.setTimeout(
                    machineOeeRepairRunningUiV29,
                    150
                );


                return result;
            };
    }


    /*
     * Also repair an already-running JC when
     * the page is refreshed/reopened.
     */
    if (
        typeof machineOeeCheckPendingV1
        === "function"
    ) {

        const basePendingV29 =
            machineOeeCheckPendingV1;


        machineOeeCheckPendingV1 =
            async function() {

                const result =
                    await basePendingV29();


                window.setTimeout(
                    machineOeeRepairRunningUiV29,
                    20
                );


                return result;
            };
    }


    window.machineOeeRepairRunningUiV29 =
        machineOeeRepairRunningUiV29;


    window.setTimeout(
        machineOeeRepairRunningUiV29,
        300
    );


    window.setTimeout(
        machineOeeRepairRunningUiV29,
        1000
    );

})();

/* MACHINE_OEE_MODE_VISIBILITY_AND_LIVE_RIGHT_V31 */

(function () {

    let syncTimerV31 =
        null;


    function currentJcModeV31() {

        let hasRun =
            false;


        try {

            hasRun =
                Boolean(
                    machineOeeActiveRunV1
                    ?.run_id
                    ||
                    machineOeePendingRunV1
                    ?.run_id
                );

        } catch (_) {

            hasRun =
                false;
        }


        let fetched =
            false;


        try {

            fetched =
                Boolean(
                    machineOeeCurrentFetchedJcV1
                );

        } catch (_) {

            fetched =
                false;
        }


        const jcValue =
            String(
                document.getElementById(
                    "machine-oee-jc-input"
                )?.value
                || ""
            ).trim();


        /*
         * MACHINE_OEE_START_PERSISTENCE_GUARD_V37
         *
         * Production Start/Stop belongs to a persisted JC run.
         * Merely typing/fetching a JC must not make the page look
         * as if production has already started.
         */
        return hasRun;
    }


    function toggleFieldV31(
        input,
        show
    ) {

        if (!input) {
            return;
        }


        const field =
            input.closest(
                ".oee-direct-field-v3"
            )
            ||
            input.closest(
                ".oee-loss-period-field-v16"
            );


        if (field) {

            field.classList.toggle(
                "oee-time-hidden-v31",
                !show
            );
        }


        input.disabled =
            !show;
    }


    function syncTimeModeV31() {

        const jcMode =
            currentJcModeV31();


        const jcStart =
            document.getElementById(
                "oee-direct-start-time-v3"
            );


        const jcEnd =
            document.getElementById(
                "oee-direct-stop-time-v3"
            );


        const lossStart =
            document.getElementById(
                "oee-loss-start-v16"
            );


        const lossEnd =
            document.getElementById(
                "oee-loss-stop-v16"
            );


        /*
         * JC MODE
         *
         * Show:
         *   Qty
         *   JC Start/End
         *   Cycle
         *   Load/Unload
         *
         * Hide:
         *   No-JC loss Start/End
         */
        toggleFieldV31(
            jcStart,
            jcMode
        );


        toggleFieldV31(
            jcEnd,
            jcMode
        );


        /*
         * NO-JC MODE
         *
         * Show:
         *   Loss Start/End
         *
         * Hide:
         *   JC Production Start/End
         */
        toggleFieldV31(
            lossStart,
            !jcMode
        );


        toggleFieldV31(
            lossEnd,
            !jcMode
        );
    }


    function placeLiveOeeRightV31() {

        const host =
            document.getElementById(
                "machine-live-oee-host-v1"
            );


        if (!host) {
            return;
        }


        const aside =
            host.closest(
                "aside"
            )
            ||
            document.querySelector(
                ".workspace-grid > aside"
            );


        if (!aside) {
            return;
        }


        /*
         * Keep Live OEE directly below
         * Machine Context and above later
         * dynamically-created side cards.
         */
        const firstCard =
            Array.from(
                aside.children
            ).find(
                function(node) {

                    return (
                        node !== host
                        &&
                        node.classList
                        ?.contains(
                            "card"
                        )
                    );
                }
            );


        if (
            firstCard
            &&
            firstCard.nextElementSibling
                !== host
        ) {

            firstCard.insertAdjacentElement(
                "afterend",
                host
            );
        }
    }


    function syncAllV31() {

        window.clearTimeout(
            syncTimerV31
        );


        syncTimerV31 =
            window.setTimeout(
                function() {

                    syncTimeModeV31();

                    placeLiveOeeRightV31();

                },
                20
            );
    }


    /*
     * JC typing must immediately switch mode.
     */
    const jcInput =
        document.getElementById(
            "machine-oee-jc-input"
        );


    if (jcInput) {

        jcInput.addEventListener(
            "input",
            syncAllV31
        );


        jcInput.addEventListener(
            "change",
            syncAllV31
        );
    }


    /*
     * Existing JC mode function remains authority
     * for enable/disable behavior.
     *
     * V31 only adds correct VISIBILITY.
     */
    if (
        typeof window.machineOeeApplyEntryModeV26
        === "function"
    ) {

        const baseModeV31 =
            window.machineOeeApplyEntryModeV26;


        window.machineOeeApplyEntryModeV26 =
            function() {

                const result =
                    baseModeV31();


                syncAllV31();


                return result;
            };
    }


    /*
     * Dynamic OEE/JC elements are created after
     * fetch/start/resume, so keep UI synchronized.
     */
    const observer =
        new MutationObserver(
            syncAllV31
        );


    observer.observe(
        document.body,
        {
            childList:true,
            subtree:true
        }
    );


    window.machineOeeSyncModeVisibilityV31 =
        syncAllV31;


    window.setTimeout(
        syncAllV31,
        100
    );


    window.setTimeout(
        syncAllV31,
        500
    );


    window.setTimeout(
        syncAllV31,
        1200
    );

})();



/* MACHINE_OEE_SAVE_CONFIRM_AND_KPI_V32 */

(function () {

    let toastTimerV32 =
        null;


    function machineOeePctV32(
        value
    ) {

        if (
            value === null
            ||
            value === undefined
            ||
            value === ""
        ) {

            return "-";
        }


        const number =
            Number(
                value
            );


        if (
            !Number.isFinite(
                number
            )
        ) {

            return "-";
        }


        return (
            number * 100
        ).toFixed(
            2
        ) + "%";
    }


    function machineOeeShowDbToastV32(
        title,
        message
    ) {

        let toast =
            document.getElementById(
                "machine-oee-db-toast-v32"
            );


        if (!toast) {

            toast =
                document.createElement(
                    "div"
                );


            toast.id =
                "machine-oee-db-toast-v32";


            document.body.appendChild(
                toast
            );
        }


        toast.innerHTML = `

            <i
                class="fa fa-check-circle"
                aria-hidden="true"
            ></i>

            <div>

                <strong>
                    ${machineOeeEscapeV1(
                        title
                    )}
                </strong>

                <span>
                    ${machineOeeEscapeV1(
                        message
                    )}
                </span>

            </div>
        `;


        toast.classList.add(
            "show"
        );


        window.clearTimeout(
            toastTimerV32
        );


        toastTimerV32 =
            window.setTimeout(
                function() {

                    toast.classList.remove(
                        "show"
                    );

                },
                4000
            );
    }


    /*
     * PERFORMANCE_FIX_LIVE_OEE_SHARED_V1
     *
     * Startup intentionally calls the Live OEE refresh more
     * than once. If an identical session request is already
     * in flight, share that Promise instead of opening a
     * second HTTP request.
     */
    const machineOeeLiveOeePendingV1 =
        new Map();


    async function machineOeeGetLiveOeeSharedV1(
        sessionId
    ) {

        const key =
            String(
                sessionId
                || ""
            ).trim();


        if (!key) {
            throw new Error(
                "OEE session is not available."
            );
        }


        if (
            machineOeeLiveOeePendingV1.has(
                key
            )
        ) {
            return machineOeeLiveOeePendingV1.get(
                key
            );
        }


        const promise =
            (async function() {

                const response =
                    await fetch(
                        "/api/oee-machine/session/"
                        +
                        encodeURIComponent(
                            key
                        )
                        +
                        "/live-oee",
                        {
                            cache:
                                "no-store"
                        }
                    );


                const data =
                    await response.json();


                return {
                    response:
                        response,

                    data:
                        data
                };
            })();


        machineOeeLiveOeePendingV1.set(
            key,
            promise
        );


        try {

            return await promise;

        } finally {

            machineOeeLiveOeePendingV1.delete(
                key
            );
        }
    }


    async function machineOeeRefreshLiveV32() {

        /* MACHINE_OEE_LIVE_RUN_REHYDRATE_V42 */

        let run =
            machineOeeActiveRunV1
            ||
            machineOeePendingRunV1;


        /*
         * The database is the authority.
         *
         * If layered frontend code temporarily loses the
         * active/pending run object, restore it once from
         * the normal persisted pending-run API.
         *
         * This is NOT polling.
         */
        if (
            !run
            ||
            !run.session_id
        ) {

            try {

                const context =
                    window.NMTG_MACHINE_OEE_CONTEXT
                    || {};


                const machineId =
                    Number(
                        context.machine_id
                        || 0
                    );


                if (machineId > 0) {

                    const pendingResultV32 =
                        await machineOeeGetPendingSharedV1(
                            machineId
                        );


                    const response = {
                        ok:
                            pendingResultV32.ok,

                        status:
                            pendingResultV32.status
                    };


                    const data =
                        pendingResultV32.data;


                    const persistedRun =
                        data?.pending_run
                        || null;


                    if (
                        response.ok
                        &&
                        data?.success !== false
                        &&
                        data?.has_pending_run === true
                        &&
                        persistedRun
                        &&
                        persistedRun.run_id
                        &&
                        persistedRun.session_id
                    ) {

                        machineOeePendingRunV1 =
                            persistedRun;


                        machineOeeActiveRunV1 =
                            persistedRun;


                        run =
                            persistedRun;
                    }
                }

            } catch (_) {

                /*
                 * Existing Live OEE fallback below will
                 * display "-" if restore genuinely fails.
                 */
            }
        }


        const host =
            document.getElementById(
                "machine-live-oee-host-v1"
            );


        if (!host) {
            return;
        }


        if (
            !run
            ||
            !run.session_id
        ) {

            host.innerHTML = `

                
            `;


            return;
        }


        try {

            const liveResult =
                await machineOeeGetLiveOeeSharedV1(
                    run.session_id
                );


            const response =
                liveResult.response;


            const data =
                liveResult.data;


            if (
                !response.ok
                ||
                data.success === false
            ) {

                throw new Error(
                    data.error
                    ||
                    "Unable to calculate Live OEE."
                );
            }


            if (
                data.calculation_ready
                === false
            ) {

                host.innerHTML = `

                    <section
                        class="machine-live-v32"
                    >

                        <div
                            class="machine-live-head-v32"
                        >

                            <strong>
                                Live Machine OEE
                            </strong>

                        </div>


                        <div
                            class="machine-live-note-v32"
                        >

                            ${machineOeeEscapeV1(
                                data.message
                                ||
                                "OEE formula is not ready."
                            )}

                        </div>

                    </section>
                `;


                return;
            }


            const pvaNote =
                String(
                    data.plan_vs_actual_note
                    || ""
                ).trim();


            host.innerHTML = `

                <section
                    class="machine-live-v32"
                >

                    <div
                        class="machine-live-head-v32"
                    >

                        <strong>
                            Live Machine OEE
                        </strong>


                        <span>

                            ${machineOeeEscapeV1(
                                data.machine
                                ?.machine_no
                                || ""
                            )}

                        </span>

                    </div>


                    <div
                        class="machine-live-kpis-v32"
                    >

                        <div
                            class="machine-live-kpi-v32"
                        >

                            <span>
                                Plan vs Actual
                            </span>

                            <strong>

                                ${machineOeePctV32(
                                    data.plan_vs_actual
                                )}

                            </strong>

                        </div>


                        <div
                            class="machine-live-kpi-v32"
                        >

                            <span>
                                PR
                            </span>

                            <strong>

                                ${machineOeePctV32(
                                    data.pr_ratio
                                )}

                            </strong>

                        </div>


                        <div
                            class="
                                machine-live-kpi-v32
                                oee
                            "
                        >

                            <span>
                                OEE
                            </span>

                            <strong>

                                ${machineOeePctV32(
                                    data.oee_ratio
                                )}

                            </strong>

                        </div>

                    </div>


                    ${
                        pvaNote
                        ?
                        `

                            <div
                                class="machine-live-note-v32"
                            >

                                ${machineOeeEscapeV1(
                                    pvaNote
                                )}

                            </div>
                        `
                        :
                        ""
                    }

                </section>
            `;


        } catch (error) {

            ERP.toast(
                error.message
                || "Unable to calculate Live OEE.",
                "error"
            );
        }
    }


    /*
     * V32 becomes the current Live OEE renderer.
     */
    try {

        machineOeeRefreshLiveCalcV1 =
            machineOeeRefreshLiveV32;

    } catch (_) {
    }


    window.machineOeeRefreshLiveCalcV1 =
        machineOeeRefreshLiveV32;


    /*
     * Watch existing feedback.
     *
     * We do NOT change the save transaction itself.
     * Existing API success remains the authority.
     */
    function machineOeeSyncSaveFeedbackV32() {

        const progress =
            document.getElementById(
                "oee-direct-feedback-v3"
            );


        if (progress) {

            const text =
                String(
                    progress.textContent
                    || ""
                ).trim()
                .toLowerCase();


            if (
                text === "saving..."
            ) {

                progress.dataset
                    .dbConfirmedV32 =
                    "0";


                progress.classList.remove(
                    "oee-db-confirm-v32"
                );
            }


            if (
                (
                    text === "saved"
                    ||
                    text === "progress saved"
                )
                &&
                progress.dataset
                    .dbConfirmedV32
                    !== "1"
            ) {

                progress.dataset
                    .dbConfirmedV32 =
                    "1";


                progress.classList.add(
                    "oee-db-confirm-v32"
                );


                progress.innerHTML = `

                    <i
                        class="fa fa-check-circle"
                        aria-hidden="true"
                    ></i>

                    <span>
                        Progress saved to database
                    </span>
                `;


                machineOeeShowDbToastV32(
                    "Saved to Database",
                    "Production and OEE losses were saved successfully."
                );


                window.setTimeout(
                    machineOeeRefreshLiveV32,
                    80
                );
            }
        }


        const machineLoss =
            document.getElementById(
                "machine-oee-machine-loss-feedback-v13"
            );


        if (machineLoss) {

            const text =
                String(
                    machineLoss.textContent
                    || ""
                ).trim()
                .toLowerCase();


            if (
                text === "saving..."
            ) {

                machineLoss.dataset
                    .dbConfirmedV32 =
                    "0";


                machineLoss.classList.remove(
                    "oee-db-confirm-v32"
                );
            }


            if (
                text.includes(
                    "machine losses saved"
                )
                &&
                machineLoss.dataset
                    .dbConfirmedV32
                    !== "1"
            ) {

                machineLoss.dataset
                    .dbConfirmedV32 =
                    "1";


                machineLoss.classList.add(
                    "oee-db-confirm-v32"
                );


                const confirmedMessageV6 =
                    "Machine losses saved to database";


                machineLoss.innerHTML = `

                    <i
                        class="fa fa-check-circle"
                        aria-hidden="true"
                    ></i>

                    <span>
                        ${confirmedMessageV6}
                    </span>
                `;


                machineOeeShowDbToastV32(
                    "Saved to Database",
                    confirmedMessageV6
                );
            }
        }
    }


    const observerV32 =
        new MutationObserver(
            machineOeeSyncSaveFeedbackV32
        );


    observerV32.observe(
        document.body,
        {
            childList:true,
            subtree:true,
            characterData:true
        }
    );


    window.setTimeout(
        machineOeeSyncSaveFeedbackV32,
        200
    );


    window.setTimeout(
        machineOeeRefreshLiveV32,
        350
    );

    window.setTimeout(
        machineOeeRefreshLiveV32,
        1000
    );



})();


/* MACHINE_OEE_JMS_TOAST_BRIDGE_V33 */

(function () {

    window.machineOeeShowDbToastV32 =
        function(
            title,
            message,
            type
        ) {

            const toastMessage =
                String(
                    message
                    || title
                    || "Saved successfully."
                );


            if (
                typeof showToast
                === "function"
            ) {

                showToast(
                    toastMessage,
                    type || "success"
                );
            }
        };


    /*
     * Remove any V32 toast element if an older runtime
     * layer created one before this bridge loaded.
     */
    const oldToast =
        document.getElementById(
            "machine-oee-db-toast-v32"
        );


    if (oldToast) {
        oldToast.remove();
    }

})();

/* V33 TOAST BRIDGE END */



/* MACHINE_OEE_DURATION_HMS_V34 */

(function () {

    let wireTimerV34 =
        null;


    const durationConfigV34 = [

        {
            displayId:
                "oee-direct-cycle-hms-v34",

            minId:
                "machine-oee-cycle-min-v1",

            secId:
                "machine-oee-cycle-sec-v1"
        },

        {
            displayId:
                "oee-direct-load-hms-v34",

            minId:
                "machine-oee-load-min-v1",

            secId:
                "machine-oee-load-sec-v1"
        }
    ];


    function numberV34(
        value
    ) {

        const number =
            Number(
                value
                || 0
            );


        if (
            !Number.isFinite(
                number
            )
            ||
            number < 0
        ) {

            return 0;
        }


        return Math.floor(
            number
        );
    }


    /*
     * MM_SS_DURATION_V1
     *
     * DB structure:   minutes + seconds
     * Visible format: MM:SS
     *
     * Minutes are NOT capped at 59. A 120 minute cycle
     * shows as 120:30, never as 02:00:30.
     */
    function sourceToHmsV34(
        minuteInput,
        secondInput
    ) {

        const totalMinutes =
            numberV34(
                minuteInput?.value
            );


        const seconds =
            Math.min(
                numberV34(
                    secondInput?.value
                ),
                59
            );


        return (
            String(totalMinutes)
                .padStart(
                    2,
                    "0"
                )
            +
            ":"
            +
            String(seconds)
                .padStart(
                    2,
                    "0"
                )
        );
    }


    function formatTypingV34(
        input
    ) {

        const digits =
            String(
                input.value
                || ""
            )
            .replace(
                /\D/g,
                ""
            )
            .slice(
                0,
                6
            );


        let value =
            digits.slice(
                0,
                2
            );


        if (
            digits.length >= 2
        ) {

            value += ":";
        }


        if (
            digits.length > 2
        ) {

            value +=
                digits.slice(
                    2,
                    4
                );
        }


        if (
            digits.length >= 4
        ) {

            value += ":";
        }


        if (
            digits.length > 4
        ) {

            value +=
                digits.slice(
                    4,
                    6
                );
        }


        input.value =
            value;
    }


    function parseHmsV34(
        value
    ) {

        const raw =
            String(
                value
                || ""
            ).trim();


        if (!raw) {
            return null;
        }


        /*
         * MM:SS with minutes unbounded.
         */
        if (raw.includes(":")) {

            const parts =
                raw.split(":");


            if (parts.length !== 2) {
                return null;
            }


            const mm = Number(parts[0]);
            const ss = Number(parts[1]);


            if (
                !Number.isInteger(mm)
                ||
                !Number.isInteger(ss)
                ||
                mm < 0
                ||
                ss < 0
                ||
                ss > 59
            ) {
                return null;
            }


            return {
                hours: 0,
                minutes: mm,
                seconds: ss
            };
        }


        /*
         * Bare digits are read RIGHT to LEFT: the last two
         * are seconds. This is the whole point of the change.
         * 330 is 3 min 30 sec, not 330 minutes.
         */
        if (!/^\d+$/.test(raw)) {
            return null;
        }


        /*
         * SHORT_IS_MINUTES_V1
         *
         * 1 or 2 digits with no colon are MINUTES.
         * Most cycle times here are whole minutes, so 5
         * means 5 minutes. For under a minute, type 0:45.
         */
        if (raw.length <= 2) {

            return {
                hours: 0,
                minutes: Number(raw),
                seconds: 0
            };
        }


        /*
         * 3 or more digits: the last two are seconds.
         * 230 is 2 min 30 sec. 12030 is 120 min 30 sec.
         */
        const ss2 =
            Number(
                raw.slice(-2)
            );


        const mm2 =
            Number(
                raw.slice(0, -2)
            );


        if (ss2 > 59) {
            return null;
        }


        return {
            hours: 0,
            minutes: mm2,
            seconds: ss2
        };
    }


    /*
     * MM_SS_NORMALIZE_V1
     *
     * Cycle and Load are DURATIONS, so the clock-time
     * normaliser is wrong for them: it reads 230 as
     * 2 hours 30 minutes. This one reads it as 2:30.
     */
    function normalizeMmSsV34(
        value
    ) {

        const parsed =
            parseHmsV34(
                value
            );


        if (!parsed) {
            return null;
        }


        return (
            String(parsed.minutes)
                .padStart(
                    2,
                    "0"
                )
            +
            ":"
            +
            String(parsed.seconds)
                .padStart(
                    2,
                    "0"
                )
        );
    }


    window.normalizeMmSsV1 =
        normalizeMmSsV34;


    function syncDisplayToSourceV34(
        config,
        showError
    ) {

        const display =
            document.getElementById(
                config.displayId
            );


        const minuteInput =
            document.getElementById(
                config.minId
            );


        const secondInput =
            document.getElementById(
                config.secId
            );


        if (
            !display
            ||
            !minuteInput
            ||
            !secondInput
        ) {

            return false;
        }


        const parsed =
            parseHmsV34(
                display.value
            );


        if (!parsed) {

            if (
                showError
                &&
                display.value
            ) {

                if (
                    typeof showToast
                    === "function"
                ) {

                    showToast(
                        "Enter duration as MM:SS.",
                        "error"
                    );
                }
            }


            return false;
        }


        minuteInput.value =
            String(
                (
                    parsed.hours
                    * 60
                )
                +
                parsed.minutes
            );


        secondInput.value =
            String(
                parsed.seconds
            );


        return true;
    }


    function buildDurationInputV34(
        config
    ) {

        const minuteInput =
            document.getElementById(
                config.minId
            );


        const secondInput =
            document.getElementById(
                config.secId
            );


        if (
            !minuteInput
            ||
            !secondInput
        ) {

            return;
        }


        const pair =
            minuteInput.closest(
                ".oee-direct-time-pair-v3"
            );


        if (!pair) {

            return;
        }


        const field =
            pair.closest(
                ".oee-direct-field-v3"
            );


        if (!field) {

            return;
        }


        pair.classList.add(
            "oee-duration-source-hidden-v34"
        );


        let display =
            document.getElementById(
                config.displayId
            );


        if (!display) {

            display =
                document.createElement(
                    "input"
                );


            display.id =
                config.displayId;


            display.type =
                "text";


            display.inputMode =
                "numeric";


            display.autocomplete =
                "off";


            display.placeholder =
                "MM:SS";


            display.className =
                "oee-duration-hms-v34";


            field.insertBefore(
                display,
                pair
            );


            /*
             * OEE_CYCLE_LOAD_TIME_ENTRY_V111
             *
             * Cycle Time and Load / Unload Time now use
             * the same operator-entry behaviour as the
             * existing Start / End time fields.
             *
             * Important:
             * - never insert ":" while typing
             * - allow normal cursor editing
             * - normalize only when entry is committed
             * - keep V34 hidden minute/second source fields
             */

            display.addEventListener(
                "focus",
                function () {

                    display.setAttribute(
                        "maxlength",
                        "8"
                    );


                    display.setAttribute(
                        "inputmode",
                        "numeric"
                    );


                    display.setAttribute(
                        "autocomplete",
                        "off"
                    );


                    display.setAttribute(
                        "placeholder",
                        "MM:SS"
                    );


                    display.setCustomValidity(
                        ""
                    );
                }
            );


            display.addEventListener(
                "input",
                function () {

                    display.dataset
                        .userEditedV34 =
                        "1";


                    /*
                     * Same as Start / End:
                     *
                     * Do NOT auto-format while typing.
                     *
                     * Examples while operator types:
                     *
                     * 2
                     * 23
                     * 230
                     * 1230
                     *
                     * Formatting happens only when the
                     * operator leaves/commits the field.
                     */
                    display.setCustomValidity(
                        ""
                    );
                }
            );


            display.addEventListener(
                "change",
                function () {

                    const raw =
                        String(
                            display.value
                            || ""
                        ).trim();


                    if (!raw) {
                        return;
                    }


                    if (
                        typeof window.normalizeMmSsV1
                        !== "function"
                    ) {

                        return;
                    }


                    const normalized =
                        window.normalizeMmSsV1(
                            raw
                        );


                    /*
                     * Blur owns visible validation.
                     * Do not interrupt the operator here.
                     */
                    if (
                        normalized === null
                    ) {

                        return;
                    }


                    display.value =
                        normalized;


                    display.setCustomValidity(
                        ""
                    );


                    syncDisplayToSourceV34(
                        config,
                        false
                    );
                }
            );


            display.addEventListener(
                "blur",
                function () {

                    const raw =
                        String(
                            display.value
                            || ""
                        ).trim();


                    /*
                     * Preserve existing Cycle / Load empty
                     * value behaviour.
                     */
                    if (!raw) {

                        display.value =
                            "00:00";


                        display.setCustomValidity(
                            ""
                        );


                        syncDisplayToSourceV34(
                            config,
                            false
                        );


                        return;
                    }


                    if (
                        typeof window.normalizeMmSsV1
                        !== "function"
                    ) {

                        return;
                    }


                    const normalized =
                        window.normalizeMmSsV1(
                            raw
                        );


                    if (
                        normalized === null
                    ) {

                        display.setCustomValidity(
                            "Enter duration as MM:SS."
                        );


                        display.reportValidity();


                        return;
                    }


                    display.setCustomValidity(
                        ""
                    );


                    display.value =
                        normalized;


                    /*
                     * Keep the existing V34 architecture:
                     *
                     * visible HH:MM:SS
                     *        |
                     *        v
                     * hidden minute + second fields
                     *
                     * Existing save and OEE calculation
                     * logic therefore remains unchanged.
                     */
                    syncDisplayToSourceV34(
                        config,
                        false
                    );


                    display.dispatchEvent(
                        new Event(
                            "change",
                            {
                                bubbles:
                                    true
                            }
                        )
                    );
                }
            );
        }


        /*
         * Initial value / refreshed running JC.
         *
         * Do not overwrite something the operator
         * is currently typing.
         */
        if (
            display.dataset
                .userEditedV34
                !== "1"
        ) {

            display.value =
                sourceToHmsV34(
                    minuteInput,
                    secondInput
                );
        }
    }


    function wireDurationsV34() {

        for (
            const config
            of durationConfigV34
        ) {

            buildDurationInputV34(
                config
            );
        }
    }


    function syncAllBeforeSaveV34() {

        for (
            const config
            of durationConfigV34
        ) {

            syncDisplayToSourceV34(
                config,
                false
            );
        }
    }


    /*
     * Capture phase:
     * ensure hidden minute/second fields are updated
     * BEFORE existing Save Progress / Complete handlers
     * read them.
     */
    document.addEventListener(
        "click",
        function (event) {

            const button =
                event.target
                ?.closest(
                    "button"
                );


            if (!button) {

                return;
            }


            const id =
                String(
                    button.id
                    || ""
                );


            const text =
                String(
                    button.textContent
                    || ""
                )
                .replace(
                    /\s+/g,
                    " "
                )
                .trim()
                .toLowerCase();


            if (
                id.includes(
                    "save"
                )
                ||
                id.includes(
                    "complete"
                )
                ||
                text.includes(
                    "save progress"
                )
                ||
                text.includes(
                    "complete operation"
                )
            ) {

                syncAllBeforeSaveV34();
            }

        },
        true
    );


    /*
     * Production controls are dynamically moved/rendered.
     * Re-wire only when DOM changes.
     */
    const observerV34 =
        new MutationObserver(
            function () {

                window.clearTimeout(
                    wireTimerV34
                );


                wireTimerV34 =
                    window.setTimeout(
                        wireDurationsV34,
                        30
                    );
            }
        );


    observerV34.observe(
        document.body,
        {
            childList:
                true,

            subtree:
                true
        }
    );


    window.machineOeeWireDurationsV34 =
        wireDurationsV34;


    window.setTimeout(
        wireDurationsV34,
        100
    );


    window.setTimeout(
        wireDurationsV34,
        500
    );

})();

/* V34 END */


/* OEE_CORE_CURRENT_SESSION_KPI_FRONTEND_V47 */

(function () {

    function pctV47(
        value
    ) {

        if (
            value === null
            ||
            value === undefined
            ||
            value === ""
        ) {

            return "-";
        }


        const number =
            Number(
                value
            );


        if (
            !Number.isFinite(
                number
            )
        ) {

            return "-";
        }


        return (
            number * 100
        ).toFixed(2)
        + "%";
    }


    function escapeV47(
        value
    ) {

        return String(
            value ?? ""
        )
        .replace(
            /&/g,
            "&amp;"
        )
        .replace(
            /</g,
            "&lt;"
        )
        .replace(
            />/g,
            "&gt;"
        )
        .replace(
            /"/g,
            "&quot;"
        )
        .replace(
            /'/g,
            "&#039;"
        );
    }


    function hostV47() {

        return document.getElementById(
            "machine-live-oee-host-v1"
        );
    }


    function shiftV47() {

        return String(
            document.getElementById(
                "machine-oee-shift-v1"
            )?.value
            || ""
        ).trim();
    }


    function machineIdV47() {

        try {

            const context =
                window
                    .NMTG_MACHINE_OEE_CONTEXT
                || {};


            const machineId =
                Number(
                    context.machine_id
                    || 0
                );


            if (machineId > 0) {
                return machineId;
            }

        } catch (_) {
        }


        return Number(
            window.NMTG_MACHINE_OEE_CONTEXT.machine_id
        ) || 0;
    }


    function emptyV47(
        message
    ) {

        const host =
            hostV47();


        if (!host) {
            return;
        }


        host.innerHTML = `

            <section
                class="machine-live-v32"
            >

                <div
                    class="machine-live-head-v32"
                >

                    <strong>
                        Machine OEE
                    </strong>

                </div>


                <div
                    class="machine-live-kpis-v32"
                >

                    <div
                        class="machine-live-kpi-v32"
                    >

                        <span>
                            Plan vs Actual
                        </span>

                        <strong>
                            -
                        </strong>

                    </div>


                    <div
                        class="machine-live-kpi-v32"
                    >

                        <span>
                            PR
                        </span>

                        <strong>
                            -
                        </strong>

                    </div>


                    <div
                        class="
                            machine-live-kpi-v32
                            oee
                        "
                    >

                        <span>
                            OEE
                        </span>

                        <strong>
                            -
                        </strong>

                    </div>

                </div>


                ${
                    message
                    ?
                    `

                        <div
                            class="machine-live-note-v32"
                        >
                            ${escapeV47(
                                message
                            )}
                        </div>
                    `
                    :
                    ""
                }

            </section>
        `;
    }


    /*
     * PERFORMANCE_FIX_CURRENT_SESSION_KPI_SHARED_V2
     *
     * Startup can request the same Machine + Shift KPI more
     * than once a few hundred milliseconds apart.
     *
     * Share in-flight work and retain the parsed result for
     * 1500 ms. Genuine later refreshes are therefore still
     * fetched normally.
     */
    const currentSessionKpiCacheV47 =
        new Map();


    async function getCurrentSessionKpiSharedV47(
        machineId,
        shiftName
    ) {

        const key =
            String(machineId)
            + "|"
            + String(
                shiftName
                || ""
            ).trim();


        const now =
            Date.now();


        const cached =
            currentSessionKpiCacheV47.get(
                key
            );


        if (
            cached
            &&
            cached.expiresAt > now
        ) {

            return cached.promise;
        }


        const promise =
            (async function() {

                const response =
                    await fetch(
                        "/api/oee-machine/"
                        +
                        "current-session-kpi/"
                        +
                        encodeURIComponent(
                            machineId
                        )
                        +
                        "?shift_name="
                        +
                        encodeURIComponent(
                            shiftName
                        ),
                        {
                            cache:
                                "no-store"
                        }
                    );


                const data =
                    (
                        typeof
                            machineOeeReadApiResponseV2
                        === "function"
                    )
                    ?
                    await machineOeeReadApiResponseV2(
                        response,
                        "Load Machine OEE KPI"
                    )
                    :
                    await response.json();


                return {
                    ok:
                        response.ok,

                    status:
                        response.status,

                    data:
                        data
                };
            })();


        currentSessionKpiCacheV47.set(
            key,
            {
                promise:
                    promise,

                expiresAt:
                    now + 1500
            }
        );


        try {

            return await promise;

        } catch (error) {

            currentSessionKpiCacheV47.delete(
                key
            );

            throw error;
        }
    }



    async function refreshV47() {

        const host =
            hostV47();


        if (!host) {
            return;
        }


        const machineId =
            machineIdV47();


        const shiftName =
            shiftV47();


        if (machineId <= 0) {

            emptyV47(
                "Selected machine is not available."
            );

            return;
        }


        if (!shiftName) {

            emptyV47(
                "Select Shift to view Machine OEE."
            );

            return;
        }


        try {

            const kpiResult =
                await getCurrentSessionKpiSharedV47(
                    machineId,
                    shiftName
                );


            const response = {
                ok:
                    kpiResult.ok,

                status:
                    kpiResult.status
            };


            const data =
                kpiResult.data;


            if (
                !response.ok
                ||
                data.success === false
            ) {

                throw new Error(
                    data.error
                    ||
                    "Unable to load Machine OEE."
                );
            }


            if (
                data.has_session
                !== true
                ||
                !data.session
            ) {

                emptyV47(
                    data.message
                    ||
                    "No OEE entry exists for this shift today."
                );

                return;
            }


            const row =
                data.session;


            host.innerHTML = `

                <section
                    class="machine-live-v32"
                >

                    <div
                        class="machine-live-head-v32"
                    >

                        <strong>
                            Machine OEE
                        </strong>


                        <span>

                            ${escapeV47(
                                row.machine_no
                                || ""
                            )}

                            |

                            ${escapeV47(
                                row.shift_name
                                || ""
                            )}

                        </span>

                    </div>


                    <div
                        class="machine-live-kpis-v32"
                    >

                        <div
                            class="machine-live-kpi-v32"
                        >

                            <span>
                                Plan vs Actual
                            </span>

                            <strong>

                                ${pctV47(
                                    row.plan_vs_actual
                                )}

                            </strong>

                        </div>


                        <div
                            class="machine-live-kpi-v32"
                        >

                            <span>
                                PR
                            </span>

                            <strong>

                                ${pctV47(
                                    row.pr_ratio
                                )}

                            </strong>

                        </div>


                        <div
                            class="
                                machine-live-kpi-v32
                                oee
                            "
                        >

                            <span>
                                OEE
                            </span>

                            <strong>

                                ${pctV47(
                                    row.oee_ratio
                                )}

                            </strong>

                        </div>

                    </div>


                    <div
                        class="machine-live-note-v32"
                    >

                        Session
                        ${escapeV47(
                            row.session_id
                        )}

                        |

                        ${escapeV47(
                            row.session_date
                            || ""
                        )}

                    </div>

                </section>
            `;


        } catch (error) {

            emptyV47(
                error.message
                ||
                "Unable to load Machine OEE."
            );
        }
    }


    /*
     * Make THIS the current KPI refresh function.
     *
     * It does not use activeRun/pendingRun.
     */
    try {

        machineOeeRefreshLiveCalcV1 =
            refreshV47;

    } catch (_) {
    }


    window.machineOeeRefreshLiveCalcV1 =
        refreshV47;


    window.machineOeeRefreshStoredSessionV47 =
        refreshV47;


    /*
     * Refresh whenever Shift changes.
     */
    const shiftSelect =
        document.getElementById(
            "machine-oee-shift-v1"
        );


    if (shiftSelect) {

        shiftSelect.addEventListener(
            "change",
            function() {

                window.setTimeout(
                    refreshV47,
                    80
                );
            }
        );
    }


    /*
     * Existing V32 has old delayed render calls.
     * Run after them once so persisted session KPI
     * becomes final owner of the right-side panel.
     *
     * This is not polling.
     */
    window.setTimeout(
        refreshV47,
        1200
    );


    window.setTimeout(
        refreshV47,
        1800
    );


    /*
     * Complete Job already reloads this page.
     * This early refresh is useful before that reload.
     */
    document.addEventListener(
        "click",
        function(event) {

            const button =
                event.target?.closest?.(
                    "#machine-oee-complete-btn-v1"
                );


            if (!button) {
                return;
            }


            window.setTimeout(
                refreshV47,
                500
            );

        },
        true
    );

})();

/* OEE_CORE_CURRENT_SESSION_KPI_FRONTEND_V47_END */


/* OEE_CORE_TYPED_KPI_PREVIEW_FRONTEND_V48 */

(function () {

    let timerV48 = null;


    function numberV48(
        id
    ) {

        const value =
            Number(
                document.getElementById(
                    id
                )?.value
                || 0
            );


        return Number.isFinite(value)
            ? value
            : 0;
    }


    function pctV48(
        value
    ) {

        if (
            value === null
            ||
            value === undefined
            ||
            value === ""
        ) {
            return "-";
        }


        const n = Number(value);


        if (!Number.isFinite(n)) {
            return "-";
        }


        return (
            n * 100
        ).toFixed(2) + "%";
    }


    function machineIdV48() {

        return Number(
            window
                .NMTG_MACHINE_OEE_CONTEXT
                ?.machine_id
            || 0
        );
    }


    function runExistsV48() {

        try {

            return Boolean(
                machineOeeActiveRunV1
                ||
                machineOeePendingRunV1
            );

        } catch (_) {

            return false;
        }
    }


    function lossRowsV48() {

        return Array.from(
            document.querySelectorAll(
                ".oee-direct-loss-input-v3"
            )
        )
        .map(
            function(input) {

                return {
                    loss_code:
                        String(
                            input.dataset
                                .lossCodeV3
                            || ""
                        ).trim(),

                    loss_minutes:
                        Number(
                            input.value
                            || 0
                        ) || 0
                };
            }
        );
    }


    function renderV48(
        data
    ) {

        const host =
            document.getElementById(
                "machine-live-oee-host-v1"
            );


        if (!host) {
            return;
        }


        host.innerHTML = `

            <section
                class="machine-live-v32"
            >

                <div
                    class="machine-live-head-v32"
                >

                    <strong>
                        Live Machine OEE
                    </strong>

                    <span>
                        Preview
                    </span>

                </div>


                <div
                    class="machine-live-kpis-v32"
                >

                    <div
                        class="machine-live-kpi-v32"
                    >

                        <span>
                            Plan vs Actual
                        </span>

                        <strong>
                            ${pctV48(
                                data.plan_vs_actual
                            )}
                        </strong>

                    </div>


                    <div
                        class="machine-live-kpi-v32"
                    >

                        <span>
                            PR
                        </span>

                        <strong>
                            ${pctV48(
                                data.pr_ratio
                            )}
                        </strong>

                    </div>


                    <div
                        class="
                            machine-live-kpi-v32
                            oee
                        "
                    >

                        <span>
                            OEE
                        </span>

                        <strong>
                            ${pctV48(
                                data.oee_ratio
                            )}
                        </strong>

                    </div>

                </div>

            </section>
        `;
    }


    async function refreshV48() {

        if (!runExistsV48()) {
            return;
        }


        const machineId =
            machineIdV48();


        if (!machineId) {
            return;
        }


        const losses =
            lossRowsV48();


        if (losses.length !== 27) {
            return;
        }


        const payload = {

            machine_id:
                machineId,

            oee_start_time:
                String(
                    document.getElementById(
                        "oee-direct-start-time-v3"
                    )?.value
                    || ""
                ).trim(),

            oee_end_time:
                String(
                    document.getElementById(
                        "oee-direct-stop-time-v3"
                    )?.value
                    || ""
                ).trim(),

            ok_qty:
                numberV48(
                    "machine-oee-ok-qty-v1"
                ),

            rejected_qty:
                numberV48(
                    "machine-oee-rejected-qty-v1"
                ),

            hold_qty:
                numberV48(
                    "machine-oee-hold-qty-v1"
                ),

            cycle_minutes:
                numberV48(
                    "machine-oee-cycle-min-v1"
                ),

            cycle_seconds:
                numberV48(
                    "machine-oee-cycle-sec-v1"
                ),

            load_unload_minutes:
                numberV48(
                    "machine-oee-load-min-v1"
                ),

            load_unload_seconds:
                numberV48(
                    "machine-oee-load-sec-v1"
                ),

            losses:
                losses
        };


        /*
         * Do not show misleading KPI until the
         * essential production values exist.
         */
        if (
            !payload.oee_start_time
            ||
            !payload.oee_end_time
            ||
            (
                payload.cycle_minutes === 0
                &&
                payload.cycle_seconds === 0
                &&
                payload.load_unload_minutes === 0
                &&
                payload.load_unload_seconds === 0
            )
        ) {
            return;
        }


        /*
         * MACHINE_OEE_LOCAL_KPI_PREVIEW_V1
         *
         * Live preview is calculated locally.
         *
         * IMPORTANT:
         * Final OEE calculation and validation on Complete
         * Process remain authoritative on the backend.
         */

        const machineNoV48 =
            String(
                window
                    .NMTG_MACHINE_OEE_CONTEXT
                    ?.machine_no
                || ""
            )
            .trim()
            .toUpperCase()
            .replace(
                /\\s+/g,
                " "
            );


        const allLossCodesV48 =
            Array.from(
                {
                    length:
                        27
                },
                function(_, index) {

                    return (
                        "A"
                        +
                        String(
                            index + 1
                        )
                    );
                }
            );


        const p01MachinesV48 =
            new Set([
                "CNC 01",
                "CNC 02"
            ]);


        const p02MachinesV48 =
            new Set([
                "CNC 03",
                "CNC 05",
                "CNC 06",
                "CNC 31"
            ]);


        const p06MachinesV48 =
            new Set([
                "CNC 15",
                "CNC 17",
                "VMC 01",
                "VMC 02",
                "VMC 03",

                "CNC 11",
                "CNC 19",
                "CNC 20",
                "CNC 27",

                "CNC 16",
                "CNC 24",
                "CNC 34",
                "VMC 04",
                "VMC 6",

                "CNC 10",
                "CNC 13",
                "CNC 22",
                "CNC 23",
                "CNC 25",
                "CNC 26",
                "CNC 28",
                "CNC 29",
                "CNC 33"
            ]);


        let arCodesV48 =
            null;

        let prCodesV48 =
            null;

        let targetDeductCodeV48 =
            "";


        if (
            p01MachinesV48.has(
                machineNoV48
            )
        ) {

            arCodesV48 =
                allLossCodesV48;

            prCodesV48 = [
                "A17",
                "A21",
                "A22"
            ];

            targetDeductCodeV48 =
                "A7";

        } else if (
            p02MachinesV48.has(
                machineNoV48
            )
        ) {

            arCodesV48 =
                allLossCodesV48;

            prCodesV48 = [
                "A17",
                "A21",
                "A22"
            ];

            targetDeductCodeV48 =
                "A8";

        } else if (
            p06MachinesV48.has(
                machineNoV48
            )
        ) {

            prCodesV48 = [
                "A4",
                "A6",
                "A9",
                "A16"
            ];


            const prSetV48 =
                new Set(
                    prCodesV48
                );


            arCodesV48 =
                allLossCodesV48.filter(
                    function(code) {

                        return !prSetV48.has(
                            code
                        );
                    }
                );


            targetDeductCodeV48 =
                "A7";

        } else {

            /*
             * CNC 32 and any machine without a confirmed
             * Excel formula profile remain intentionally
             * unsupported.
             */
            return;
        }


        const lossMapV48 =
            Object.create(
                null
            );


        for (
            const item
            of losses
        ) {

            const code =
                String(
                    item.loss_code
                    || ""
                )
                .trim()
                .toUpperCase();


            const minutes =
                Math.max(
                    Number(
                        item.loss_minutes
                        || 0
                    )
                    || 0,
                    0
                );


            if (code) {

                lossMapV48[
                    code
                ] = minutes;
            }
        }


        const sumCodesV48 =
            function(codes) {

                return codes.reduce(
                    function(total, code) {

                        return (
                            total
                            +
                            Number(
                                lossMapV48[
                                    code
                                ]
                                || 0
                            )
                        );
                    },
                    0
                );
            };


        /*
         * Match backend time calculation:
         *
         * default = 660 minutes
         * valid Start + Stop = actual duration
         * cross-midnight is supported.
         */
        const timeToSecondsV48 =
            function(value) {

                const match =
                    String(
                        value
                        || ""
                    )
                    .trim()
                    .match(
                        /^(\d{2}):(\d{2})(?::(\d{2}))?$/
                    );


                if (!match) {
                    return null;
                }


                const hour =
                    Number(
                        match[1]
                    );

                const minute =
                    Number(
                        match[2]
                    );

                const second =
                    Number(
                        match[3]
                        || 0
                    );


                if (
                    hour > 23
                    ||
                    minute > 59
                    ||
                    second > 59
                ) {
                    return null;
                }


                return (
                    hour * 3600
                    +
                    minute * 60
                    +
                    second
                );
            };


        let plannedMinutesV48 =
            660;


        const startSecondsV48 =
            timeToSecondsV48(
                payload.oee_start_time
            );

        const endSecondsV48 =
            timeToSecondsV48(
                payload.oee_end_time
            );


        if (
            startSecondsV48
            !== null
            &&
            endSecondsV48
            !== null
        ) {

            let diffSecondsV48 =
                endSecondsV48
                -
                startSecondsV48;


            if (
                diffSecondsV48 < 0
            ) {

                diffSecondsV48 +=
                    24 * 60 * 60;
            }


            plannedMinutesV48 =
                Math.max(
                    diffSecondsV48
                    / 60,
                    0
                );
        }


        const okQtyV48 =
            Math.max(
                Number(
                    payload.ok_qty
                    || 0
                )
                || 0,
                0
            );


        const rejectedQtyV48 =
            Math.max(
                Number(
                    payload.rejected_qty
                    || 0
                )
                || 0,
                0
            );


        const holdQtyV48 =
            Math.max(
                Number(
                    payload.hold_qty
                    || 0
                )
                || 0,
                0
            );


        const totalQtyV48 =
            okQtyV48
            +
            rejectedQtyV48
            +
            holdQtyV48;


        const idealCycleMinutesV48 =
            Math.max(
                Number(
                    payload.cycle_minutes
                    || 0
                )
                || 0,
                0
            )
            +
            (
                Math.max(
                    Number(
                        payload.cycle_seconds
                        || 0
                    )
                    || 0,
                    0
                )
                / 60
            )
            +
            Math.max(
                Number(
                    payload.load_unload_minutes
                    || 0
                )
                || 0,
                0
            )
            +
            (
                Math.max(
                    Number(
                        payload.load_unload_seconds
                        || 0
                    )
                    || 0,
                    0
                )
                / 60
            );


        const runMinutesV48 =
            okQtyV48
            *
            idealCycleMinutesV48;


        const arLossV48 =
            sumCodesV48(
                arCodesV48
            );


        const prLossV48 =
            sumCodesV48(
                prCodesV48
            );


        const targetDeductMinutesV48 =
            Number(
                lossMapV48[
                    targetDeductCodeV48
                ]
                || 0
            );


        const availableTimeV48 =
            plannedMinutesV48;


        const utilizationV48 =
            Math.max(
                availableTimeV48
                -
                arLossV48,
                0
            );


        const afterPrV48 =
            Math.max(
                utilizationV48
                -
                prLossV48,
                0
            );


        const arRatioV48 =
            availableTimeV48
            ?
                utilizationV48
                /
                availableTimeV48
            :
                0;


        const prRatioV48 =
            afterPrV48
            ?
                runMinutesV48
                /
                afterPrV48
            :
                0;


        const qrRatioV48 =
            totalQtyV48
            ?
                okQtyV48
                /
                totalQtyV48
            :
                0;


        const oeeRatioV48 =
            arRatioV48
            *
            prRatioV48
            *
            qrRatioV48;


        let targetQtyV48 =
            null;

        let planVsActualV48 =
            null;


        if (
            idealCycleMinutesV48 > 0
        ) {

            const targetMinutesV48 =
                Math.max(
                    plannedMinutesV48
                    -
                    targetDeductMinutesV48,
                    0
                );


            targetQtyV48 =
                targetMinutesV48
                /
                idealCycleMinutesV48;


            if (
                targetQtyV48 > 0
            ) {

                planVsActualV48 =
                    totalQtyV48
                    /
                    targetQtyV48;
            }
        }


        renderV48({
            success:
                true,

            calculation_ready:
                true,

            planned_minutes:
                plannedMinutesV48,

            run_minutes:
                runMinutesV48,

            ideal_cycle_minutes:
                idealCycleMinutesV48,

            ar_loss:
                arLossV48,

            pr_loss:
                prLossV48,

            target_deduct_minutes:
                targetDeductMinutesV48,

            target_qty:
                targetQtyV48,

            plan_vs_actual:
                planVsActualV48,

            ar_ratio:
                arRatioV48,

            pr_ratio:
                prRatioV48,

            qr_ratio:
                qrRatioV48,

            oee_ratio:
                oeeRatioV48
        });
    }


    function scheduleV48() {

        window.clearTimeout(
            timerV48
        );


        timerV48 =
            window.setTimeout(
                refreshV48,
                1200
            );
    }


    /*
     * Event delegation is required because the
     * Direct Entry controls are rendered dynamically.
     */
    document.addEventListener(
        "input",
        function(event) {

            const target =
                event.target;


            if (!target) {
                return;
            }


            if (
                target.matches(
                    "#oee-direct-start-time-v3,"
                    + "#oee-direct-stop-time-v3,"
                    + "#oee-direct-cycle-hms-v34,"
                    + "#oee-direct-load-hms-v34,"
                    + "#machine-oee-ok-qty-v1,"
                    + "#machine-oee-rejected-qty-v1,"
                    + "#machine-oee-hold-qty-v1,"
                    + ".oee-direct-loss-input-v3"
                )
            ) {

                /*
                 * V34 synchronizes visible HH:MM:SS
                 * back to hidden minute/second fields.
                 */
                window.setTimeout(
                    scheduleV48,
                    30
                );
            }
        },
        true
    );


    document.addEventListener(
        "change",
        function(event) {

            const target =
                event.target;


            if (
                target
                &&
                target.matches(
                    "#oee-direct-start-time-v3,"
                    + "#oee-direct-stop-time-v3,"
                    + "#oee-direct-cycle-hms-v34,"
                    + "#oee-direct-load-hms-v34,"
                    + "#machine-oee-ok-qty-v1,"
                    + "#machine-oee-rejected-qty-v1,"
                    + "#machine-oee-hold-qty-v1,"
                    + ".oee-direct-loss-input-v3"
                )
            ) {

                window.setTimeout(
                    scheduleV48,
                    30
                );
            }
        },
        true
    );


    window.machineOeeRefreshTypedKpiV48 =
        refreshV48;


    window.setTimeout(
        scheduleV48,
        1000
    );

})();

/* OEE_CORE_TYPED_KPI_PREVIEW_FRONTEND_V48_END */


/* OEE_CORE_REASON_STATE_V49 */

(function () {

    /*
     * Reason controls are dynamic.
     *
     * Preserve the operator's selected reason even if
     * another OEE renderer rebuilds the reason fields.
     */
    const state =
        window.machineOeeReasonStateV49
        || {
            rejection: {
                touched:false,
                value:""
            },

            hold: {
                touched:false,
                value:""
            }
        };


    window.machineOeeReasonStateV49 =
        state;


    function stateForV49(
        type
    ) {

        return (
            type === "hold"
            ? state.hold
            : state.rejection
        );
    }


    function idsV49(
        type
    ) {

        const isHold =
            type === "hold";


        return {
            select:
                isHold
                ? "machine-oee-hold-reason-v9"
                : "machine-oee-rejection-reason-v1",

            other:
                isHold
                ? "machine-oee-hold-other-v9"
                : "machine-oee-rejection-other-v9"
        };
    }


    function readDomV49(
        type
    ) {

        const ids =
            idsV49(
                type
            );


        const select =
            document.getElementById(
                ids.select
            );


        if (!select) {
            return "";
        }


        const selected =
            String(
                select.value
                || ""
            ).trim();


        if (
            selected !== "Other"
        ) {

            return selected;
        }


        return String(
            document.getElementById(
                ids.other
            )?.value
            || ""
        ).trim();
    }


    function rememberV49(
        type
    ) {

        const target =
            stateForV49(
                type
            );


        target.touched =
            true;


        target.value =
            readDomV49(
                type
            );
    }


    /*
     * Cache operator selection immediately.
     */
    document.addEventListener(
        "change",
        function (event) {

            const id =
                String(
                    event.target?.id
                    || ""
                );


            if (
                id ===
                "machine-oee-hold-reason-v9"
            ) {

                rememberV49(
                    "hold"
                );

                return;
            }


            if (
                id ===
                "machine-oee-rejection-reason-v1"
            ) {

                rememberV49(
                    "rejection"
                );
            }

        },
        true
    );


    /*
     * Cache custom "Other" text too.
     */
    document.addEventListener(
        "input",
        function (event) {

            const id =
                String(
                    event.target?.id
                    || ""
                );


            if (
                id ===
                "machine-oee-hold-other-v9"
            ) {

                rememberV49(
                    "hold"
                );

                return;
            }


            if (
                id ===
                "machine-oee-rejection-other-v9"
            ) {

                rememberV49(
                    "rejection"
                );
            }

        },
        true
    );


    /*
     * If a dynamic renderer rebuilds a reason control,
     * restore the selected value into the new control.
     */
    const buildBaseV49 =
        window.machineOeeBuildReasonControlV9;


    window.machineOeeBuildReasonControlV9 =
        function (
            type,
            slot,
            oldValue
        ) {

            const saved =
                stateForV49(
                    type
                );


            const restoreValue =
                saved.touched
                ? saved.value
                : oldValue;


            return buildBaseV49(
                type,
                slot,
                restoreValue
            );
        };


    /*
     * Completion validation uses this function.
     *
     * Prefer current DOM value.
     * If the field was just rebuilt and is temporarily
     * blank, use the operator's cached selection.
     */
    const valueBaseV49 =
        window.machineOeeReasonValueV9;


    window.machineOeeReasonValueV9 =
        function (
            type
        ) {

            const current =
                String(
                    valueBaseV49(
                        type
                    )
                    || ""
                ).trim();


            const saved =
                stateForV49(
                    type
                );


            if (current) {

                saved.touched =
                    true;

                saved.value =
                    current;

                return current;
            }


            if (
                saved.touched
            ) {

                return String(
                    saved.value
                    || ""
                ).trim();
            }


            return "";
        };


    /*
     * When Qty returns to zero, the existing reset must
     * also clear our cached reason.
     */
    const resetBaseV49 =
        window.machineOeeResetReasonV9;


    window.machineOeeResetReasonV9 =
        function (
            type
        ) {

            const result =
                resetBaseV49(
                    type
                );


            const saved =
                stateForV49(
                    type
                );


            saved.touched =
                false;

            saved.value =
                "";


            return result;
        };


})();

/* OEE_CORE_REASON_STATE_V49_END */


/* OEE_CORE_REASON_RUN_STORAGE_V50 */

(function () {

    function currentRunV50() {

        try {

            return (
                machineOeeActiveRunV1
                ||
                machineOeePendingRunV1
                ||
                null
            );

        } catch (_) {

            return null;
        }
    }


    function idsV50(
        type
    ) {

        if (
            type === "hold"
        ) {

            return {
                select:
                    "machine-oee-hold-reason-v9",

                other:
                    "machine-oee-hold-other-v9"
            };
        }


        return {
            select:
                "machine-oee-rejection-reason-v1",

            other:
                "machine-oee-rejection-other-v9"
        };
    }


    function keyV50(
        type,
        run
    ) {

        const runId =
            Number(
                run?.run_id
                || 0
            );


        if (runId <= 0) {
            return "";
        }


        return (
            "nmtg_oee_reason_v50_"
            + runId
            + "_"
            + type
        );
    }


    function readDomV50(
        type
    ) {

        const ids =
            idsV50(
                type
            );


        const select =
            document.getElementById(
                ids.select
            );


        if (!select) {

            return {
                selected:"",
                value:""
            };
        }


        const selected =
            String(
                select.value
                || ""
            ).trim();


        if (!selected) {

            return {
                selected:"",
                value:""
            };
        }


        if (
            selected !== "Other"
        ) {

            return {
                selected:
                    selected,

                value:
                    selected
            };
        }


        const other =
            String(
                document.getElementById(
                    ids.other
                )?.value
                || ""
            ).trim();


        return {
            selected:
                "Other",

            value:
                other
        };
    }


    function saveV50(
        type
    ) {

        const run =
            currentRunV50();


        const key =
            keyV50(
                type,
                run
            );


        if (!key) {
            return;
        }


        const data =
            readDomV50(
                type
            );


        if (!data.selected) {
            return;
        }


        try {

            sessionStorage.setItem(
                key,
                JSON.stringify(
                    data
                )
            );

        } catch (_) {
        }
    }


    function loadV50(
        type,
        run
    ) {

        const key =
            keyV50(
                type,
                run
            );


        if (!key) {
            return null;
        }


        try {

            const raw =
                sessionStorage.getItem(
                    key
                );


            if (!raw) {
                return null;
            }


            const data =
                JSON.parse(
                    raw
                );


            if (
                !data
                ||
                !data.selected
            ) {
                return null;
            }


            return {
                selected:
                    String(
                        data.selected
                        || ""
                    ).trim(),

                value:
                    String(
                        data.value
                        || ""
                    ).trim()
            };

        } catch (_) {

            return null;
        }
    }


    /*
     * This is now the authoritative getter used by
     * Complete Job.
     */
    window.machineOeeCoreReasonValueV50 =
        function (
            type,
            run
        ) {

            const current =
                readDomV50(
                    type
                );


            if (
                current.selected
                &&
                current.value
            ) {

                const key =
                    keyV50(
                        type,
                        run
                    );


                if (key) {

                    try {

                        sessionStorage.setItem(
                            key,
                            JSON.stringify(
                                current
                            )
                        );

                    } catch (_) {
                    }
                }


                return current.value;
            }


            const saved =
                loadV50(
                    type,
                    run
                );


            return String(
                saved?.value
                || ""
            ).trim();
        };


    /*
     * Save immediately when operator chooses a reason.
     */
    document.addEventListener(
        "change",
        function (
            event
        ) {

            const id =
                String(
                    event.target?.id
                    || ""
                );


            if (
                id ===
                "machine-oee-hold-reason-v9"
            ) {

                saveV50(
                    "hold"
                );

                return;
            }


            if (
                id ===
                "machine-oee-rejection-reason-v1"
            ) {

                saveV50(
                    "rejection"
                );
            }

        },
        true
    );


    /*
     * Save custom Other text while typing.
     */
    document.addEventListener(
        "input",
        function (
            event
        ) {

            const id =
                String(
                    event.target?.id
                    || ""
                );


            if (
                id ===
                "machine-oee-hold-other-v9"
            ) {

                saveV50(
                    "hold"
                );

                return;
            }


            if (
                id ===
                "machine-oee-rejection-other-v9"
            ) {

                saveV50(
                    "rejection"
                );
            }

        },
        true
    );


})();

/* OEE_CORE_REASON_RUN_STORAGE_V50_END */


/* OEE_UI_CLEANUP_V58 */

(function () {

    let detailRequestV58 = null;
    let shiftOverrideDateReadyLoadedV58 = false; // OEE_API_DEDUP_V80


    function cleanV58(
        value
    ) {

        return String(
            value ?? ""
        ).trim();
    }


    function escV58(
        value
    ) {

        return cleanV58(
            value
        )
        .replace(
            /&/g,
            "&amp;"
        )
        .replace(
            /</g,
            "&lt;"
        )
        .replace(
            />/g,
            "&gt;"
        )
        .replace(
            /"/g,
            "&quot;"
        )
        .replace(
            /'/g,
            "&#039;"
        );
    }


    function todayV58() {

        const d =
            new Date();


        return (
            d.getFullYear()
            + "-"
            + String(
                d.getMonth() + 1
            ).padStart(
                2,
                "0"
            )
            + "-"
            + String(
                d.getDate()
            ).padStart(
                2,
                "0"
            )
        );
    }


    function currentRunV58() {

        try {

            return (
                machineOeeActiveRunV1
                ||
                machineOeePendingRunV1
                ||
                null
            );

        } catch (_) {

            return null;
        }
    }


    /* -----------------------------------------------------
       DATE
       ----------------------------------------------------- */

    function ensureDateV58() {

        const controls =
            document.querySelector(
                ".machine-shift-controls-v11"
            );


        if (!controls) {
            return;
        }


        let field =
            document.getElementById(
                "oee-ui-date-field-v58"
            );


        if (!field) {

            field =
                document.createElement(
                    "div"
                );


            field.id =
                "oee-ui-date-field-v58";


            field.className =
                "machine-shift-control-v11 "
                + "oee-ui-date-control-v58";


            field.innerHTML = `

                <label
                    for="oee-ui-date-v58"
                >

                    <i
                        class="fa fa-calendar"
                        aria-hidden="true"
                    ></i>

                    Date

                </label>


                <input
                    id="oee-ui-date-v58"
                    type="date"
                    value="${todayV58()}"
                >
            `;


            controls.insertBefore(
                field,
                controls.firstChild
            );


            document.getElementById(
                "oee-ui-date-v58"
            )?.addEventListener(
                "change",
                syncDateV58
            );
        }


        syncDateV58();

        // PASS8_DATE_RESTORE_ONCE_V1
        try {
            const raw = sessionStorage.getItem(
                "nmtg_oee_start_date_once_v1"
            );

            if (raw) {
                sessionStorage.removeItem(
                    "nmtg_oee_start_date_once_v1"
                );

                const saved = JSON.parse(raw);
                const currentMachine = String(
                    (window.NMTG_MACHINE_OEE_CONTEXT || {}).machine_id || ""
                );
                const selectedDate = String(saved.entry_date || "");

                if (
                    String(saved.machine_id || "") === currentMachine
                    && /^\d{4}-\d{2}-\d{2}$/.test(selectedDate)
                ) {
                    const top = document.getElementById(
                        "oee-ui-date-v58"
                    );
                    const real = document.getElementById(
                        "oee-loss-entry-date-v16"
                    );

                    if (top) {
                        top.value = selectedDate;
                        top.dataset.initializedV58 = "1";
                    }

                    if (real) {
                        real.value = selectedDate;
                    }

                    syncDateV58();
                }
            }
        } catch (_) {}

        /*
         * SHIFT1_OVERRIDE_DATE_READY_V3
         *
         * OEE Date control is created after the original
         * Shift initialization. Reload the Shift 1 override
         * once the Date control is ready.
         */
                if (!shiftOverrideDateReadyLoadedV58) {
            shiftOverrideDateReadyLoadedV58 = true;

window.setTimeout(
            function() {

                if (
                    typeof window
                        .machineOeeLoadShift1OverrideV2
                    === "function"
                ) {

                    window
                        .machineOeeLoadShift1OverrideV2();
                }
            },
            0
        );
        }
    }


    function syncDateV58() {

        const top =
            document.getElementById(
                "oee-ui-date-v58"
            );


        const real =
            document.getElementById(
                "oee-loss-entry-date-v16"
            );


        if (
            !top
            ||
            !real
        ) {
            return;
        }


        if (
            !top.dataset.initializedV58
        ) {

            if (
                cleanV58(
                    real.value
                )
            ) {

                top.value =
                    real.value;
            }


            top.dataset.initializedV58 =
                "1";
        }


        if (
            cleanV58(
                top.value
            )
        ) {

            real.value =
                top.value;
        }


        const dateField =
            real.closest(
                ".oee-loss-period-field-v16"
            );


        if (dateField) {

            dateField.classList.add(
                "oee-ui-hide-loss-date-v58"
            );
        }


        const period =
            document.getElementById(
                "oee-loss-period-v16"
            );


        const grid =
            period?.querySelector(
                ".oee-loss-period-grid-v16"
            );


        if (grid) {

            grid.style.gridTemplateColumns =
                "repeat(2,minmax(150px,1fr))";
        }


        /*
         * When a JC is running, loss Start/End use
         * Production Start/Stop, therefore the old
         * loss-period box has no visible purpose.
         */
        if (period) {

            period.style.display =
                currentRunV58()
                ? "none"
                : "";
        }
    }


    /* -----------------------------------------------------
       JC DATA
       ----------------------------------------------------- */

    async function fetchDetailsV58(
        jc
    ) {

        const jobCard =
            cleanV58(
                jc
            );


        if (!jobCard) {
            return null;
        }


        const cache =
            window.machineOeeUiDataV58
            || {};


        if (
            cache.jobCard
            === jobCard
            &&
            cache.data
        ) {

            return cache.data;
        }


        if (
            detailRequestV58
            &&
            detailRequestV58.jobCard
            === jobCard
        ) {

            return await
                detailRequestV58.promise;
        }


        const promise =
            (async function () {

                try {

                    const response =
                        await fetch(
                            "/api/quality_check/fetch/"
                            +
                            encodeURIComponent(
                                jobCard
                            ),
                            {
                                cache:
                                    "no-store"
                            }
                        );


                    const data =
                        await response.json();


                    if (
                        !response.ok
                        ||
                        data.success === false
                    ) {

                        return null;
                    }


                    window.machineOeeUiDataV58 = {
                        jobCard:
                            jobCard,

                        data:
                            data
                    };


                    return data;


                } catch (_) {

                    return null;
                }

            })();


        detailRequestV58 = {
            jobCard:
                jobCard,

            promise:
                promise
        };


        const result =
            await promise;


        detailRequestV58 =
            null;


        return result;
    }


    function matchingItemV58(
        data,
        run
    ) {

        const items =
            Array.isArray(
                data?.items
            )
                ? data.items
                : [];


        const wanted =
            cleanV58(
                run?.item_name
            ).toLowerCase();


        if (wanted) {

            const found =
                items.find(
                    function (
                        item
                    ) {

                        return (
                            cleanV58(
                                item?.item_name
                            ).toLowerCase()
                            === wanted
                        );
                    }
                );


            if (found) {
                return found;
            }
        }


        return (
            items[0]
            || {}
        );
    }


    function sizeV58(
        item
    ) {

        const name =
            cleanV58(
                item?.item_name
            );


        const marker =
            " - ";


        const pos =
            name.lastIndexOf(
                marker
            );


        if (
            pos >= 0
            &&
            pos + marker.length
                < name.length
        ) {

            return name.slice(
                pos + marker.length
            ).trim();
        }


        const dia =
            cleanV58(
                item?.dia
            );


        const length =
            cleanV58(
                item?.length
            );


        if (
            dia
            &&
            length
        ) {

            return (
                dia
                + " x "
                + length
            );
        }


        return "";
    }


    function nextProcessV58(
        item,
        current
    ) {

        const list =
            Array.isArray(
                item?.processes
            )
                ? item.processes
                : [];


        const wanted =
            cleanV58(
                current
            ).toLowerCase();


        const index =
            list.findIndex(
                function (
                    process
                ) {

                    return (
                        cleanV58(
                            process
                        ).toLowerCase()
                        === wanted
                    );
                }
            );


        if (
            index >= 0
            &&
            index + 1 < list.length
        ) {

            return cleanV58(
                list[
                    index + 1
                ]
            );
        }


        return "";
    }


    function cellV58(
        label,
        value,
        wide=false
    ) {

        const text =
            cleanV58(
                value
            );


        if (!text) {
            return "";
        }


        return `

            <div
                class="
                    oee-ui-jc-info-v58
                    ${wide ? "wide" : ""}
                "
            >

                <span>
                    ${escV58(label)}
                </span>

                <strong>
                    ${escV58(text)}
                </strong>

            </div>
        `;
    }


    function processCellV58(currentProcess, runId) {

        const text = cleanV58(currentProcess) || "";

        const _opts = [
            "Finish Operation",
            "CNC Machining 1st Side",
            "CNC Machining 2nd Side",
            "CNC Machining 3rd Side",
            "CNC Machining 4th Side",
            "CNC Machining 5th Side"
        ];

        const _listId = "oee-process-list-v58";

        const _optHtml = _opts.map(function(o) {
            return '<option value="' + escV58(o) + '"></option>';
        }).join("");

        return `
            <div class="oee-ui-jc-info-v58 oee-process-cell-v58">
                <span>Current Process</span>
                <datalist id="${_listId}">${_optHtml}</datalist>
                <input
                    type="text"
                    class="oee-process-input-v58"
                    list="${_listId}"
                    value="${escV58(text)}"
                    placeholder="Select or type process..."
                    autocomplete="off"
                    data-run-id="${escV58(String(runId || ""))}"
                >
            </div>
        `;
    }


    async function completionCardV58(
        run
    ) {

        if (
            !run
            ||
            !run.run_id
        ) {

            return null;
        }


        try {

            const data =
                await window
                    .machineOeeGetCompletionContextSharedV1(
                        run.run_id
                    );


            return (
                data?.card
                || null
            );


        } catch (_) {

            return null;
        }
    }


    function buildDetailsV58(
        data,
        run,
        completion
    ) {

        const item =
            matchingItemV58(
                data,
                run
            );


        const currentProcess =
            cleanV58(
                run?.process_name
                ||
                completion?.current_process
                ||
                item?.wip_status
            );


        const nextProcess =
            cleanV58(
                completion?.next_process
            )
            ||
            nextProcessV58(
                item,
                currentProcess
            );


        return `

            <div
                class="
                    oee-ui-jc-grid-v58
                    oee-ui-jc-grid-compact-v70
                "
            >

                ${cellV58(
                    "Item / Model",
                    item?.item_name
                    || run?.item_name
                )}


                ${processCellV58(
                    currentProcess,
                    run?.run_id
                )}


                ${cellV58(
                    "Next Process",
                    nextProcess
                )}

            </div>
        `;
    }


    /* -----------------------------------------------------
       RUNNING CARD
       ----------------------------------------------------- */

    async function decorateRunningV58() {

        const run =
            currentRunV58();


        if (
            !run
            ||
            !run.job_card_no
        ) {

            return;
        }


        const card =
            document.querySelector(
                "#machine-oee-jc-result-v1 "
                + ".pending-machine-v1"
            )
            ||
            document.querySelector(
                "#machine-oee-jc-result-v1 "
                + ".machine-running-v1"
            );


        if (!card) {
            return;
        }


        const key =
            String(
                run.run_id
                || run.job_card_no
            );


        if (
            card.dataset.uiV58
            === key
        ) {

            syncDateV58();

            return;
        }


        const data =
            await fetchDetailsV58(
                run.job_card_no
            );


        if (!data) {
            return;
        }


        /* render immediately with null; completion fills in async below */
        const completion = null;


        const oldGrid =
            card.querySelector(
                ".jc-state-grid-v1"
            );


        if (oldGrid) {

            oldGrid.classList.add(
                "oee-ui-old-current-grid-v58"
            );
        }


        const helper =
            card.querySelector(
                ".helper"
            );


        if (helper) {

            helper.style.display =
                "none";
        }


        const paragraph =
            card.querySelector(
                "p"
            );


        if (paragraph) {

            paragraph.style.display =
                "none";
        }


        const heading =
            card.querySelector(
                "h3"
            )
            ||
            card.querySelector(
                ".machine-running-head-v1 strong"
            );


        if (heading) {

            heading.innerHTML =
                '<i class="fa fa-file-text-o" '
                +
                'aria-hidden="true"></i> '
                +
                'Job Card Details';
        }


        let details =
            card.querySelector(
                ".oee-ui-jc-details-v58"
            );


        if (!details) {

            details =
                document.createElement(
                    "div"
                );


            details.className =
                "oee-ui-jc-details-v58";


            card.appendChild(
                details
            );
        }


        function _wireProcV58(det) {
            var _pi = det.querySelector(".oee-process-input-v58");
            if (!_pi || !run || !run.run_id) { return; }
            _pi.addEventListener("change", async function () {
                var _np = (_pi.value || "").trim();
                if (!_np) { return; }
                _pi.disabled = true;
                try {
                    var _r = await fetch(
                        "/api/oee-machine/run/" + run.run_id + "/process",
                        {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ process_name: _np })
                        }
                    );
                    if (!_r.ok) {
                        ERP.toast("Could not update process. Please try again.", "error");
                    }
                } catch (_e) {
                    ERP.toast("Network error updating process.", "error");
                } finally {
                    _pi.disabled = false;
                }
            });
        }

        details.innerHTML = buildDetailsV58(data, run, completion);
        _wireProcV58(details);

        card.dataset.uiV58 = key;

        /* async: re-render with real completion data (available qty etc.) */
        completionCardV58(run).then(function (_comp) {
            if (!_comp || !details.isConnected) { return; }
            details.innerHTML = buildDetailsV58(data, run, _comp);
            _wireProcV58(details);
        });


        syncDateV58();
    }


    /* -----------------------------------------------------
       READY CARD AFTER FETCH

       Receive Material warning is deliberately untouched
       because its Received Qty field is functional.
       ----------------------------------------------------- */

    async function decorateReadyV58() {

        const fetched =
            window
                .machineOeeCurrentFetchedJcV1
            || null;


        if (
            !fetched
            ||
            !fetched.job_card_no
        ) {

            return;
        }


        const card =
            document.querySelector(
                "#machine-oee-jc-result-v1 "
                + ".jc-state-v1.success"
            );


        if (!card) {
            return;
        }


        const data =
            await fetchDetailsV58(
                fetched.job_card_no
            );


        if (!data) {
            return;
        }


        const oldGrid =
            card.querySelector(
                ".jc-state-grid-v1"
            );


        if (oldGrid) {

            oldGrid.classList.add(
                "oee-ui-old-current-grid-v58"
            );
        }


        let details =
            card.querySelector(
                ".oee-ui-jc-details-v58"
            );


        if (!details) {

            details =
                document.createElement(
                    "div"
                );


            details.className =
                "oee-ui-jc-details-v58";


            const action =
                card.querySelector(
                    ".jc-action-v1"
                );


            if (action) {

                card.insertBefore(
                    details,
                    action
                );

            } else {

                card.appendChild(
                    details
                );
            }
        }


        details.innerHTML =
            buildDetailsV58(
                data,
                {
                    job_card_no:
                        fetched.job_card_no,

                    item_name:
                        fetched.item_name,

                    process_name:
                        fetched.current_process
                        ||
                        fetched.wip_status
                },
                {
                    current_process:
                        fetched.current_process
                        ||
                        fetched.wip_status,

                    next_process:
                        fetched.next_process,

                    available_qty:
                        fetched.available_qty
                        ??
                        fetched.job_card_qty
                        ??
                        ""
                }
            );
    }


    /* -----------------------------------------------------
       APPLY
       ----------------------------------------------------- */

    async function applyV58() {

        ensureDateV58();

        syncDateV58();

        await decorateReadyV58();

        await decorateRunningV58();
    }


    /*
     * Wrap only existing render entry points.
     *
     * No MutationObserver.
     * No polling.
     */


    if (
        typeof machineOeeCheckPendingV1
        === "function"
    ) {

        const basePendingV58 =
            machineOeeCheckPendingV1;


        machineOeeCheckPendingV1 =
            async function () {

                const result =
                    await basePendingV58();


                window.setTimeout(
                    applyV58,
                    80
                );


                window.setTimeout(
                    applyV58,
                    350
                );


                return result;
            };
    }


    if (
        typeof machineOeeRenderRunningRunV1
        === "function"
    ) {

        const baseRunningV58 =
            machineOeeRenderRunningRunV1;


        machineOeeRenderRunningRunV1 =
            function (
                run
            ) {

                const result =
                    baseRunningV58(
                        run
                    );


                window.setTimeout(
                    applyV58,
                    80
                );


                window.setTimeout(
                    applyV58,
                    350
                );


                return result;
            };
    }


    if (
        typeof machineOeeFetchJcV1
        === "function"
    ) {

        const baseFetchV58 =
            machineOeeFetchJcV1;


        machineOeeFetchJcV1 =
            async function () {

                const result =
                    await baseFetchV58();


                window.setTimeout(
                    applyV58,
                    80
                );


                return result;
            };
    }


    window.machineOeeUiApplyV58 =
        applyV58;


    window.setTimeout(
        applyV58,
        150
    );


    window.setTimeout(
        applyV58,
        700
    );


    window.setTimeout(
        applyV58,
        1500
    );

})();

/* OEE_UI_CLEANUP_V58_END */


/* =========================================================
   OEE_COMPACT_MACHINE_KPI_BAR_V59
   UI ONLY
   ========================================================= */

(function () {

    let attemptsV59 = 0;
    let observerV59 = null;


    function shortLabelsV59() {

        const host =
            document.getElementById(
                "machine-live-oee-host-v1"
            );


        if (!host) {
            return;
        }


        const labels =
            host.querySelectorAll(
                ".machine-live-kpi-v32 span,"
                +
                ".machine-live-kpi-v25 span"
            );


        labels.forEach(
            function (label) {

                const text =
                    String(
                        label.textContent
                        || ""
                    )
                    .replace(
                        /\s+/g,
                        " "
                    )
                    .trim()
                    .toLowerCase();


                if (
                    text ===
                    "plan vs actual"
                ) {

                    label.textContent =
                        "PVA";
                }
            }
        );
    }


    function applyV59() {

        const switcher =
            document.getElementById(
                "oee-machine-switcher-v27"
            )
            ||
            document.querySelector(
                ".oee-machine-switcher-v27"
            );


        const kpiHost =
            document.getElementById(
                "machine-live-oee-host-v1"
            );


        if (
            !switcher
            ||
            !kpiHost
        ) {

            return false;
        }


        switcher.classList.add(
            "oee-machine-kpi-bar-v59"
        );


        let slot =
            document.getElementById(
                "oee-machine-kpi-slot-v59"
            );


        if (!slot) {

            slot =
                document.createElement(
                    "div"
                );


            slot.id =
                "oee-machine-kpi-slot-v59";


            slot.className =
                "oee-machine-kpi-slot-v59";


            switcher.appendChild(
                slot
            );
        }


        /*
         * Move the existing KPI host.
         *
         * getElementById() still finds the same node,
         * so existing V47/V48 KPI rendering continues.
         */
        if (
            kpiHost.parentElement
            !== slot
        ) {

            slot.appendChild(
                kpiHost
            );
        }


        /*
         * Old right-side Machine Context becomes redundant.
         */
        const aside =
            document.querySelector(
                ".workspace-grid > aside"
            );


        if (aside) {

            aside.classList.add(
                "oee-aside-compact-hidden-v59"
            );
        }


        shortLabelsV59();


        /*
         * KPI innerHTML changes whenever live/stored OEE
         * refreshes. Observe ONLY this KPI node.
         *
         * No OEE initialization or API call is triggered.
         */
        if (!observerV59) {

            observerV59 =
                new MutationObserver(
                    function () {

                        shortLabelsV59();
                    }
                );


            observerV59.observe(
                kpiHost,
                {
                    childList:
                        true,

                    subtree:
                        true
                }
            );
        }


        return true;
    }


    function startV59() {

        if (
            applyV59()
        ) {

            return;
        }


        attemptsV59 += 1;


        if (
            attemptsV59 < 30
        ) {

            window.setTimeout(
                startV59,
                100
            );
        }
    }


    window.setTimeout(
        startV59,
        50
    );


    window.addEventListener(
        "load",
        startV59
    );


    window.oeeCompactMachineKpiV59 =
        applyV59;

})();

/* OEE_COMPACT_MACHINE_KPI_BAR_V59_END */


/* OEE_FIRST_TWO_SECTIONS_V61 */

(function () {

    const contextV61 =
        window.NMTG_MACHINE_OEE_CONTEXT
        || {};


    /* -----------------------------------------------------
       SECTION 1 - LOAD ZONE MACHINES INTO NEW TOP STRIP

       Uses the EXISTING read-only Zone Workspace API.
       No WIP / OEE / DB logic is changed.
       ----------------------------------------------------- */

    function escapeV61(value) {

        return String(
            value === null
            || value === undefined
                ? ""
                : value
        )
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#039;");
    }


    function machinesFromResponseV61(data) {

        if (
            Array.isArray(
                data?.machines
            )
        ) {

            return data.machines;
        }


        if (
            Array.isArray(
                data?.zones
            )
        ) {

            const currentZone =
                String(
                    contextV61.zone
                    || ""
                )
                .trim()
                .toUpperCase();


            const zoneRow =
                data.zones.find(
                    function(row) {

                        return (
                            String(
                                row?.zone
                                || ""
                            )
                            .trim()
                            .toUpperCase()
                            === currentZone
                        );
                    }
                );


            if (
                Array.isArray(
                    zoneRow?.machines
                )
            ) {

                return zoneRow.machines;
            }
        }


        return [];
    }


    function renderMachineTabsV61(
        machines
    ) {

        const host =
            document.getElementById(
                "oee-sph-tabs-v60"
            );


        if (!host) {
            return;
        }


        const currentId =
            Number(
                contextV61.machine_id
                || 0
            );


        host.innerHTML =
            "";


        const rows =
            Array.isArray(machines)
                ? machines
                : [];


        for (
            const machine
            of rows
        ) {

            const id =
                Number(
                    machine?.id
                    || 0
                );


            if (!id) {
                continue;
            }


            const link =
                document.createElement(
                    "a"
                );


            link.className =
                "oee-sph-tab-v60";


            if (
                id === currentId
            ) {

                link.classList.add(
                    "active"
                );
            }


            link.href =
                "/oee-machine/operator?machine_id="
                +
                encodeURIComponent(id);


            link.dataset.machineId =
                String(id);


            link.title =
                String(
                    machine?.machine_name
                    || machine?.machine_no
                    || ""
                );


            const dot =
                document.createElement(
                    "span"
                );


            dot.className =
                "oee-sph-tab-dot-v60";


            const label =
                document.createElement(
                    "span"
                );


            label.textContent =
                String(
                    machine?.machine_no
                    || ""
                );


            link.appendChild(dot);

            link.appendChild(label);

            host.appendChild(link);
        }


        /*
         * Safety fallback:
         * never leave the top machine strip blank.
         */
        if (
            !host.children.length
            &&
            currentId
        ) {

            host.innerHTML = `

                <a
                    class="oee-sph-tab-v60 active"
                    href="#"
                >

                    <span
                        class="oee-sph-tab-dot-v60"
                    ></span>

                    <span>
                        ${escapeV61(
                            contextV61.machine_no
                            || "Machine"
                        )}
                    </span>

                </a>
            `;
        }
    }


    async function loadMachinesV61() {

        const host =
            document.getElementById(
                "oee-sph-tabs-v60"
            );


        if (!host) {
            return;
        }


        try {

            const response =
                await fetch(
                    "/api/oee-machine/zone-workspace",
                    {
                        cache:
                            "no-store"
                    }
                );


            const data =
                (
                    typeof
                        window.machineOeeReadApiResponseV2
                    === "function"
                )
                    ?
                    await window
                        .machineOeeReadApiResponseV2(
                            response,
                            "Zone machines"
                        )
                    :
                    await response.json();


            if (
                !response.ok
                ||
                data?.success === false
            ) {

                throw new Error(
                    data?.error
                    || "Unable to load Zone machines."
                );
            }


            renderMachineTabsV61(
                machinesFromResponseV61(
                    data
                )
            );


        } catch (_) {

            /*
             * If API loading ever fails, preserve any
             * server-rendered tabs already present.
             */
            if (
                !host.children.length
            ) {

                renderMachineTabsV61(
                    []
                );
            }
        }
    }


    /* -----------------------------------------------------
       SECTION 1 - MIRROR EXISTING OEE DISPLAY INTO TOP KPI

       Existing OEE calculation remains the owner.
       V61 only reads already-rendered text and mirrors it.
       ----------------------------------------------------- */

    function readKpiV61(
        wantedLabels
    ) {

        const host =
            document.getElementById(
                "machine-live-oee-host-v1"
            );


        if (!host) {
            return "-";
        }


        const wanted =
            wantedLabels.map(
                function(label) {

                    return String(label)
                        .trim()
                        .toLowerCase();
                }
            );


        const candidates =
            host.querySelectorAll(
                [
                    ".machine-live-kpi-v32",
                    ".machine-live-kpi-v25",
                    ".machine-oee-kpi-v1",
                    ".machine-oee-metric-v1"
                ].join(",")
            );


        for (
            const row
            of candidates
        ) {

            const labelElement =
                row.querySelector(
                    "span"
                );


            const valueElement =
                row.querySelector(
                    "strong"
                );


            if (
                !labelElement
                ||
                !valueElement
            ) {

                continue;
            }


            const label =
                String(
                    labelElement.textContent
                    || ""
                )
                .replace(/\s+/g, " ")
                .trim()
                .toLowerCase();


            if (
                wanted.includes(
                    label
                )
            ) {

                return (
                    String(
                        valueElement.textContent
                        || "-"
                    ).trim()
                    || "-"
                );
            }
        }


        return "-";
    }


    function setKpiV61(
        id,
        value
    ) {

        const target =
            document.getElementById(
                id
            );


        if (!target) {
            return;
        }


        target.textContent =
            value
            || "-";
    }


    function syncKpisV61() {

        setKpiV61(
            "oee-kpi-plva-val-v60",
            readKpiV61([
                "Plan vs Actual",
                "PlvA",
                "PVA"
            ])
        );


        setKpiV61(
            "oee-kpi-pr-val-v60",
            readKpiV61([
                "PR"
            ])
        );


        let oee =
            readKpiV61([
                "OEE"
            ]);


        /*
         * Older live panel may show OEE in its hero
         * instead of a KPI tile.
         */
        if (
            !oee
            ||
            oee === "-"
        ) {

            const hero =
                document.querySelector(
                    "#machine-live-oee-host-v1 "
                    +
                    ".machine-oee-hero-v1 strong"
                );


            if (hero) {

                oee =
                    String(
                        hero.textContent
                        || "-"
                    ).trim();
            }
        }


        setKpiV61(
            "oee-kpi-oee-val-v60",
            oee
        );
    }


    function watchKpisV61() {

        const host =
            document.getElementById(
                "machine-live-oee-host-v1"
            );


        if (!host) {
            return;
        }


        if (
            host.dataset
                .topKpiWatchV61
            === "1"
        ) {

            syncKpisV61();

            return;
        }


        host.dataset
            .topKpiWatchV61 =
            "1";


        const observer =
            new MutationObserver(
                function() {

                    syncKpisV61();
                }
            );


        observer.observe(
            host,
            {
                childList:true,
                subtree:true,
                characterData:true
            }
        );


        syncKpisV61();
    }


    /* -----------------------------------------------------
       INIT
       ----------------------------------------------------- */

    window.setTimeout(
        loadMachinesV61,
        120
    );


    window.setTimeout(
        watchKpisV61,
        180
    );


    window.setTimeout(
        syncKpisV61,
        500
    );


    window.setTimeout(
        syncKpisV61,
        1200
    );

})();

/* V61 END */


/* MACHINE_OEE_TOOL_ENTRY_V1_START */
/* OEE_TOOL_STANDALONE_UI_V124C */
/* OEE_TOOL_TOAST_ONLY_V124F */

(function () {

    const TOOL_HOST_ID_V1 =
        "machine-oee-tool-entry-v1";


    // TOOL_POSITION_AUTOCOMPLETE_V2
    let machineOeeToolPositionCacheV1 = [];
    async function machineOeeLoadToolPositionsV1() {
        try {
            const r = await fetch("/api/oee-machine/tool-position/list");
            const d = await r.json();
            if (r.ok && d.success && Array.isArray(d.positions)) {
                machineOeeToolPositionCacheV1 = d.positions;
            }
        } catch (e) {}
    }
    function machineOeeRenderPositionSuggestionsV2(searchEl) {
        const wrap = searchEl.closest(".machine-oee-tool-position-wrap-v134");
        if (!wrap) return;
        let box = wrap.querySelector(".machine-oee-tool-position-suggestions-v134");
        if (!box) {
            const oid = wrap.dataset.posOwnerV2 || "";
            if (oid) box = document.getElementById(oid);
        }
        if (!box) return;
        const q = String(searchEl.value || "").trim().toLowerCase();
        const rows = machineOeeToolPositionCacheV1.filter(p => {
            if (!q) return true;
            const blob = (String(p.reference_code||"") + " " + String(p.reference_name||"")).toLowerCase();
            return blob.indexOf(q) !== -1;
        }).slice(0, 30);
        if (!wrap.dataset.posOwnerV2) {
            const id = "posSug_" + Math.random().toString(36).slice(2, 9);
            box.id = id;
            wrap.dataset.posOwnerV2 = id;
            document.body.appendChild(box);
        }
        const wrapId = wrap.dataset.posOwnerV2 || "";
        if (!rows.length) { box.hidden = true; box.innerHTML = ""; return; }
        box.innerHTML = rows.map(p => {
            const code = machineOeeToolEscapeV1(p.reference_code);
            const name = machineOeeToolEscapeV1(p.reference_name);
            return `<button type="button" class="machine-oee-tool-position-suggestion-v134" data-code="${code}" data-name="${name}" data-wrap-id="${wrapId}"><span class="n">${name}</span></button>`;
        }).join("");
        const r = searchEl.getBoundingClientRect();
        box.style.top   = (r.bottom + 2) + "px";
        box.style.left  = r.left + "px";
        box.style.width = r.width + "px";
        box.hidden = false;
    }
    function machineOeeSelectPositionV2(wrap, code, name) {
        const searchEl = wrap.querySelector(".machine-oee-tool-position-search-v134");
        const codeEl = wrap.querySelector(".machine-oee-tool-position-code-v134");
        const ownerId = wrap.dataset.posOwnerV2 || "";
        const box = ownerId ? document.getElementById(ownerId) : wrap.querySelector(".machine-oee-tool-position-suggestions-v134");
        if (searchEl) searchEl.value = name;
        if (codeEl) codeEl.value = code;
        if (box) { box.hidden = true; box.innerHTML = ""; }
    }
    document.addEventListener("input", function (e) {
        if (e.target && e.target.matches?.(".machine-oee-tool-position-search-v134")) {
            machineOeeRenderPositionSuggestionsV2(e.target);
        }
    }, true);
    document.addEventListener("focus", function (e) {
        if (e.target && e.target.matches?.(".machine-oee-tool-position-search-v134")) {
            machineOeeRenderPositionSuggestionsV2(e.target);
        }
    }, true);
    document.addEventListener("mousedown", function (e) {
        const btn = e.target && e.target.closest?.(".machine-oee-tool-position-suggestion-v134");
        if (btn) {
            e.preventDefault();
            const wrapId = btn.dataset.wrapId || "";
            const wrap = wrapId
                ? document.querySelector(`[data-pos-owner-v2="${wrapId}"]`)
                : btn.closest(".machine-oee-tool-position-wrap-v134");
            if (wrap) machineOeeSelectPositionV2(wrap, btn.dataset.code || "", btn.dataset.name || "");
            return;
        }
        document.querySelectorAll(".machine-oee-tool-position-suggestions-v134:not([hidden])").forEach(box => {
            if (!box.contains(e.target)) box.hidden = true;
        });
    }, true);
    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", machineOeeLoadToolPositionsV1);
    } else {
        machineOeeLoadToolPositionsV1();
    }


    function machineOeeToolEscapeV1(
        value
    ) {

        return String(
            value === null
            || value === undefined
                ? ""
                : value
        )
            .replaceAll("&", "&amp;")
            .replaceAll("<", "&lt;")
            .replaceAll(">", "&gt;")
            .replaceAll('"', "&quot;")
            .replaceAll("'", "&#039;");
    }


    function machineOeeToolRowHtmlV1(
        position
    ) {

        const number =
            Number(position || 1);


        const canRemove =
            number > 1;


        return `

            <div
                class="machine-oee-tool-row-v1 machine-oee-tool-child-row-v125"
                data-tool-position-v1="${number}"
            >

                <div
                    class="machine-oee-tool-child-no-v125"
                >
                    <span
                        class="machine-oee-tool-position-number-v1"
                    >
                        ${number}
                    </span>
                </div>


                <div
                    class="machine-oee-tool-child-uid-v125"
                >

                    <input
                        type="text"
                        class="machine-oee-tool-uid-v1"
                        autocomplete="off"
                        placeholder="Scan / Enter Tool UID"
                    >

                    <div
                        class="machine-oee-tool-uid-error-v117"
                        hidden
                    ></div>

                </div>


                <div
                    class="machine-oee-tool-child-name-v128"
                >

                    <!-- OEE_TOOL_NAME_TEXTBOX_V129 -->

                    <input
                        type="text"
                        class="machine-oee-tool-uid-name-v117 machine-oee-tool-name-input-v129"
                        value=""
                        readonly
                        tabindex="-1"
                        aria-label="Tool Name"
                    >

                </div>


                <div
                    class="machine-oee-tool-child-position-v134"
                >
                    <div class="machine-oee-tool-position-wrap-v134">
                        <input
                            type="text"
                            class="machine-oee-tool-position-search-v134"
                            placeholder="Type position"
                            autocomplete="off"
                            aria-label="Tool Position Type"
                        >
                        <input
                            type="hidden"
                            class="machine-oee-tool-position-code-v134"
                        >
                        <div
                            class="machine-oee-tool-position-suggestions-v134"
                            hidden
                        ></div>
                    </div>
                </div>


                <div
                    class="machine-oee-tool-life-wrap-v125"
                >

                    <input
                        type="number"
                        min="0"
                        step="any"
                        inputmode="decimal"
                        class="machine-oee-tool-life-v125"
                        autocomplete="off"
                        placeholder="Tool Life"
                    >

                    <span
                        class="machine-oee-tool-uom-v125"
                        data-tool-uom-v125="UOM"
                    >
                        UOM
                    </span>

                </div>


                <div
                    class="machine-oee-tool-child-remark-v125"
                >

                    <input
                        type="text"
                        class="machine-oee-tool-remark-v125"
                        autocomplete="off"
                        maxlength="500"
                        placeholder="Optional remark"
                    >

                </div>


                <div
                    class="machine-oee-tool-child-action-v125"
                >

                    <button
                        type="button"
                        class="
                            machine-oee-tool-remove-v1
                            ${canRemove
                                ? ""
                                : "is-hidden"}
                        "
                        title="Remove Row"
                        aria-label="Remove Row"
                    >

                        <i
                            class="fa fa-trash-o"
                            aria-hidden="true"
                        ></i>

                    </button>

                </div>

            </div>
        `;
    }

    function machineOeeToolRenumberV1(
        host
    ) {

        if (!host) {
            return;
        }


        const rows =
            host.querySelectorAll(
                ".machine-oee-tool-row-v1"
            );


        rows.forEach(
            function(row, index) {

                const position =
                    index + 1;


                row.setAttribute(
                    "data-tool-position-v1",
                    String(position)
                );


                const number =
                    row.querySelector(
                        ".machine-oee-tool-position-number-v1"
                    );


                if (number) {

                    number.textContent =
                        String(position);
                }


                const title =
                    row.querySelector(
                        ".machine-oee-tool-position-v1 strong"
                    );


                if (title) {

                    title.textContent =
                        "Tool Position "
                        + position;
                }


                const remove =
                    row.querySelector(
                        ".machine-oee-tool-remove-v1"
                    );


                if (remove) {

                    remove.classList.toggle(
                        "is-hidden",
                        position === 1
                    );
                }
            }
        );
    }


    function machineOeeToolBindRowV1(
        row,
        host
    ) {

        if (
            !row
            || !host
        ) {
            return;
        }


        const remove =
            row.querySelector(
                ".machine-oee-tool-remove-v1"
            );


        if (!remove) {
            return;
        }


        remove.addEventListener(
            "click",
            function() {

                const rows =
                    host.querySelectorAll(
                        ".machine-oee-tool-row-v1"
                    );


                if (rows.length <= 1) {
                    return;
                }


                row.remove();


                machineOeeToolRenumberV1(
                    host
                );
            }
        );
    }


    function machineOeeToolAddRowV1(
        host
    ) {

        if (!host) {
            return;
        }


        const rowsHost =
            host.querySelector(
                "#machine-oee-tool-rows-v1"
            );


        if (!rowsHost) {
            return;
        }


        const nextPosition =
            rowsHost.querySelectorAll(
                ".machine-oee-tool-row-v1"
            ).length + 1;


        const wrapper =
            document.createElement(
                "div"
            );


        wrapper.innerHTML =
            machineOeeToolRowHtmlV1(
                nextPosition
            );


        const row =
            wrapper.firstElementChild;


        if (!row) {
            return;
        }


        rowsHost.appendChild(
            row
        );


        machineOeeToolBindRowV1(
            row,
            host
        );


        const firstInput =
            row.querySelector(
                "input"
            );


        if (firstInput) {

            firstInput.focus();
        }
    }


    function machineOeeToolBuildV1() {

        /* OEE_TOOL_CHILD_TABLE_V125 */

        const section =
            document.createElement(
                "section"
            );


        section.id =
            TOOL_HOST_ID_V1;


        section.className =
            "machine-oee-tool-section-v1";


        section.innerHTML = `

            <div
                class="machine-oee-tool-section-head-v1"
            >

                <div
                    class="machine-oee-tool-title-v1"
                >

                    <div
                        class="machine-oee-tool-icon-v1"
                    >

                        <i
                            class="fa fa-wrench"
                            aria-hidden="true"
                        ></i>

                    </div>


                    <div>

                        <strong>
                            Tool Entry
                        </strong>

                        <span>
                            Enter Tool UID, Tool Life and optional Remark
                        </span>

                    </div>

                </div>

            </div>


            <div
                class="machine-oee-tool-child-table-v125"
            >

                <div
                    class="machine-oee-tool-child-head-v125"
                >

                    <div>No.</div>
                    <div>Tool UID</div>
                    <div>Tool Name</div>
                    <div>Position</div>
                    <div>Tool Life</div>
                    <div>Remark</div>
                    <div></div>

                </div>


                <div
                    id="machine-oee-tool-rows-v1"
                    class="machine-oee-tool-rows-v1"
                >

                    ${machineOeeToolRowHtmlV1(
                        1
                    )}

                </div>

            </div>


            <div
                class="machine-oee-tool-add-wrap-v1"
            >

                <button
                    type="button"
                    id="machine-oee-tool-add-v1"
                    class="machine-oee-tool-add-v1"
                >

                    <i
                        class="fa fa-plus"
                        aria-hidden="true"
                    ></i>

                    <span>
                        Add Row
                    </span>

                </button>


                <button
                    type="button"
                    id="machine-oee-tool-save-v124c"
                    class="machine-oee-tool-add-v1"
                >

                    <i
                        class="fa fa-save"
                        aria-hidden="true"
                    ></i>

                    <span>
                        Save Tool Entry
                    </span>

                </button>

            </div>

        `;


        const firstRow =
            section.querySelector(
                ".machine-oee-tool-row-v1"
            );


        machineOeeToolBindRowV1(
            firstRow,
            section
        );


        const addButton =
            section.querySelector(
                "#machine-oee-tool-add-v1"
            );


        if (addButton) {

            addButton.addEventListener(
                "click",
                function() {

                    machineOeeToolAddRowV1(
                        section
                    );
                }
            );
        }


        const saveButton =
            section.querySelector(
                "#machine-oee-tool-save-v124c"
            );


        if (saveButton) {

            saveButton.addEventListener(
                "click",
                function() {

                    machineOeeToolSaveStandaloneV124C();
                }
            );
        }


        return section;
    }

    function machineOeeToolFindAnchorV1() {

        /*
         * ACTIVE JC / RUN:
         *
         * Insert immediately after the OEE Losses
         * section and before Operation Completion.
         */

        const activeLossGrid =
            document.getElementById(
                "oee-direct-loss-grid-v3"
            );


        if (activeLossGrid) {

            const activeLossSection =
                activeLossGrid.closest(
                    ".oee-direct-section-v3"
                );


            if (activeLossSection) {

                return {
                    mode:
                        "after-section",

                    anchor:
                        activeLossSection
                };
            }
        }


        /*
         * MACHINE_OEE_TOOL_SAVE_BUTTON_BOTTOM_V7
         *
         * NO-JC / TOOL ROOM / DEVELOPMENT:
         *
         * Required order:
         *
         * Losses
         * Tool Position
         * Save Losses
         *
         * The existing Save Losses action remains unchanged.
         * Only Tool Position placement is changed so the
         * save action stays at the bottom of the full form.
         */

        const machineLossSave =
            document.getElementById(
                "machine-oee-machine-loss-save-v13"
            );


        if (machineLossSave) {

            const actions =
                machineLossSave.closest(
                    ".oee-direct-actions-v3"
                );


            if (actions) {

                return {
                    mode:
                        "before-actions",

                    anchor:
                        actions
                };
            }
        }


        return null;
    }


    function machineOeeToolSyncV1() {

        const target =
            machineOeeToolFindAnchorV1();


        const existing =
            document.getElementById(
                TOOL_HOST_ID_V1
            );


        if (!target) {

            if (existing) {
                existing.remove();
            }

            return;
        }


        let section =
            existing;


        if (!section) {

            section =
                machineOeeToolBuildV1();
        }


        /*
         * NO-JC / Tool Room / Development:
         *
         * Tool Position must sit immediately before
         * the Save Losses action container.
         *
         * target.anchor is now the stable actions node,
         * never actions.previousElementSibling.
         */
        if (
            target.mode
            === "before-actions"
        ) {

            if (
                section.nextElementSibling
                !== target.anchor
            ) {

                target.anchor.insertAdjacentElement(
                    "beforebegin",
                    section
                );
            }


            return;
        }


        /*
         * ACTIVE JC:
         *
         * Keep Tool Position immediately after the
         * existing OEE Losses section.
         */
        if (
            section.previousElementSibling
            !== target.anchor
        ) {

            target.anchor.insertAdjacentElement(
                "afterend",
                section
            );
        }
    }


    let machineOeeToolTimerV1 =
        null;


    const observer =
        new MutationObserver(
            function() {

                window.clearTimeout(
                    machineOeeToolTimerV1
                );


                machineOeeToolTimerV1 =
                    window.setTimeout(
                        machineOeeToolSyncV1,
                        80
                    );
            }
        );


    observer.observe(
        document.body,
        {
            childList: true,
            subtree: true
        }
    );


    window.setTimeout(
        machineOeeToolSyncV1,
        150
    );


    window.setTimeout(
        machineOeeToolSyncV1,
        700
    );



    
    /* MACHINE_OEE_TOOL_DB_MASTER_V3 */

    let machineOeeToolMasterV3 =
        null;

    let machineOeeToolMasterPromiseV3 =
        null;


    async function machineOeeToolLoadMasterV3() {

        if (machineOeeToolMasterV3) {

            return machineOeeToolMasterV3;
        }


        if (machineOeeToolMasterPromiseV3) {

            return machineOeeToolMasterPromiseV3;
        }


        machineOeeToolMasterPromiseV3 =
            fetch(
                "/api/oee-machine/tooling-master",
                {
                    cache:
                        "no-store"
                }
            )
            .then(
                async function(response) {

                    const data =
                        await response.json();


                    if (
                        !response.ok
                        ||
                        data.success === false
                    ) {

                        throw new Error(
                            data.error
                            ||
                            "Unable to load Tooling Master."
                        );
                    }


                    machineOeeToolMasterV3 = {
                        actions:
                            Array.isArray(
                                data.actions
                            )
                                ? data.actions
                                : [],

                        corners:
                            Array.isArray(
                                data.corners
                            )
                                ? data.corners
                                : [],

                        reasons:
                            (
                                data.reasons
                                &&
                                typeof data.reasons
                                    === "object"
                            )
                                ? data.reasons
                                : {}
                    };


                    return machineOeeToolMasterV3;
                }
            )
            .finally(
                function() {

                    machineOeeToolMasterPromiseV3 =
                        null;
                }
            );


        return machineOeeToolMasterPromiseV3;
    }


    function machineOeeToolResetSelectV3(
        select,
        placeholder
    ) {

        if (!select) {
            return;
        }


        select.innerHTML =
            "";


        const option =
            document.createElement(
                "option"
            );


        option.value =
            "";

        option.textContent =
            placeholder;


        select.appendChild(
            option
        );
    }


    function machineOeeToolPopulateActionsV3(
        select,
        actions
    ) {

        machineOeeToolResetSelectV3(
            select,
            "-- Select Action --"
        );


        for (const item of actions) {

            const option =
                document.createElement(
                    "option"
                );


            option.value =
                String(
                    item.action_code
                    || ""
                );


            option.textContent =
                String(
                    item.action_name
                    || ""
                );


            option.dataset.masterIdV3 =
                String(
                    item.id
                    || ""
                );


            option.dataset.enablesCornerV3 =
                item.enables_corner
                    ? "1"
                    : "0";


            option.dataset.reasonGroupV3 =
                String(
                    item.reason_group
                    || ""
                );


            select.appendChild(
                option
            );
        }


        select.disabled =
            false;
    }


    function machineOeeToolPopulateCornersV3(
        select,
        corners
    ) {

        machineOeeToolResetSelectV3(
            select,
            "-- Select Corner --"
        );


        for (const item of corners) {

            const option =
                document.createElement(
                    "option"
                );


            option.value =
                String(
                    item.corner_code
                    || ""
                );


            option.textContent =
                String(
                    item.corner_name
                    || ""
                );


            option.dataset.masterIdV3 =
                String(
                    item.id
                    || ""
                );


            select.appendChild(
                option
            );
        }


        select.disabled =
            true;
    }


    function machineOeeToolHideReasonV3(
        row
    ) {

        const wrap =
            row.querySelector(
                ".machine-oee-tool-reason-wrap-v3"
            );


        const reason =
            row.querySelector(
                ".machine-oee-tool-reason-v3"
            );


        if (wrap) {

            wrap.hidden =
                true;
        }


        if (reason) {

            machineOeeToolResetSelectV3(
                reason,
                "-- Select Reason --"
            );
        }


        row.dataset.toolReasonGroupV3 =
            "";
    }


    async function machineOeeToolShowReasonV3(
        row,
        reasonGroup,
        labelText
    ) {

        const master =
            await machineOeeToolLoadMasterV3();


        const wrap =
            row.querySelector(
                ".machine-oee-tool-reason-wrap-v3"
            );


        const label =
            row.querySelector(
                ".machine-oee-tool-reason-label-v3"
            );


        const select =
            row.querySelector(
                ".machine-oee-tool-reason-v3"
            );


        if (
            !wrap
            ||
            !select
        ) {
            return;
        }


        const rows =
            Array.isArray(
                master.reasons[
                    reasonGroup
                ]
            )
                ? master.reasons[
                    reasonGroup
                ]
                : [];


        machineOeeToolResetSelectV3(
            select,
            "-- Select Reason --"
        );


        for (const item of rows) {

            const option =
                document.createElement(
                    "option"
                );


            option.value =
                String(
                    item.reason_code
                    || ""
                );


            option.textContent =
                String(
                    item.reason_name
                    || ""
                );


            option.dataset.masterIdV3 =
                String(
                    item.id
                    || ""
                );


            select.appendChild(
                option
            );
        }


        if (label) {

            label.textContent =
                labelText;
        }


        row.dataset.toolReasonGroupV3 =
            reasonGroup;


        wrap.hidden =
            false;
    }


    async function machineOeeToolHydrateRowV3(
        row
    ) {

        if (
            !row
            ||
            row.dataset
                .toolMasterHydratedV3
                === "1"
        ) {
            return;
        }


        const action =
            row.querySelector(
                ".machine-oee-tool-action-v1"
            );


        const corner =
            row.querySelector(
                ".machine-oee-tool-corner-v1"
            );


        if (
            !action
            ||
            !corner
        ) {
            return;
        }


        const master =
            await machineOeeToolLoadMasterV3();


        machineOeeToolPopulateActionsV3(
            action,
            master.actions
        );


        machineOeeToolPopulateCornersV3(
            corner,
            master.corners
        );


        machineOeeToolHideReasonV3(
            row
        );


        row.dataset.toolMasterHydratedV3 =
            "1";
    }


    function machineOeeToolHydrateAllV3() {

        document
            .querySelectorAll(
                ".machine-oee-tool-row-v1"
            )
            .forEach(
                function(row) {

                    machineOeeToolHydrateRowV3(
                        row
                    )
                    .catch(
                        function(error) {

                            console.error(
                                "Tooling Master load failed:",
                                error
                            );
                        }
                    );
                }
            );
    }


    document.addEventListener(
        "change",
        function(event) {

            const target =
                event.target;


            if (
                !(target instanceof HTMLElement)
            ) {
                return;
            }


            const row =
                target.closest(
                    ".machine-oee-tool-row-v1"
                );


            if (!row) {
                return;
            }


            if (
                target.classList.contains(
                    "machine-oee-tool-action-v1"
                )
            ) {

                const action =
                    target;


                const corner =
                    row.querySelector(
                        ".machine-oee-tool-corner-v1"
                    );


                const selected =
                    action.selectedOptions[
                        0
                    ]
                    || null;


                const actionCode =
                    String(
                        action.value
                        || ""
                    ).trim().toUpperCase();


                const enablesCorner =
                    Boolean(
                        selected
                        &&
                        selected.dataset
                            .enablesCornerV3
                            === "1"
                    );


                const reasonGroup =
                    String(
                        selected?.dataset
                            .reasonGroupV3
                        || ""
                    ).trim().toUpperCase();


                machineOeeToolHideReasonV3(
                    row
                );


                if (corner) {

                    corner.disabled =
                        !enablesCorner;


                    corner.value =
                        "";
                }


                if (
                    actionCode
                    === "TOOL_CHANGE"
                    &&
                    reasonGroup
                ) {

                    machineOeeToolShowReasonV3(
                        row,
                        reasonGroup,
                        "Tool Change Reason"
                    );
                }


                return;
            }


            if (
                target.classList.contains(
                    "machine-oee-tool-corner-v1"
                )
            ) {

                const action =
                    row.querySelector(
                        ".machine-oee-tool-action-v1"
                    );


                const selectedAction =
                    action?.selectedOptions[
                        0
                    ]
                    || null;


                const actionCode =
                    String(
                        action?.value
                        || ""
                    ).trim().toUpperCase();


                const reasonGroup =
                    String(
                        selectedAction?.dataset
                            .reasonGroupV3
                        || ""
                    ).trim().toUpperCase();


                if (
                    actionCode
                    === "CORNER_CHANGE"
                    &&
                    String(
                        target.value
                        || ""
                    ).trim()
                    &&
                    reasonGroup
                ) {

                    machineOeeToolShowReasonV3(
                        row,
                        reasonGroup,
                        "Corner Change Reason"
                    );

                } else {

                    machineOeeToolHideReasonV3(
                        row
                    );
                }
            }
        },
        true
    );


    const machineOeeToolMasterObserverV3 =
        new MutationObserver(
            function() {

                window.clearTimeout(
                    machineOeeToolMasterObserverV3
                        .timerV3
                );


                machineOeeToolMasterObserverV3
                    .timerV3 =
                    window.setTimeout(
                        machineOeeToolHydrateAllV3,
                        50
                    );
            }
        );


    machineOeeToolMasterObserverV3.observe(
        document.body,
        {
            childList:
                true,

            subtree:
                true
        }
    );


    window.setTimeout(
        machineOeeToolHydrateAllV3,
        150
    );


    window.setTimeout(
        machineOeeToolHydrateAllV3,
        700
    );


    /*
     * Frontend-only helper for future backend work.
     *
     * Nothing is currently saved.
     */
    /* OEE_TOOL_CHILD_TABLE_SAVE_V126 */

    window.machineOeeGetToolRowsV1 =
        function() {

            const host =
                document.getElementById(
                    TOOL_HOST_ID_V1
                );


            if (!host) {
                return [];
            }


            const rows =
                Array.from(
                    host.querySelectorAll(
                        ".machine-oee-tool-row-v1"
                    )
                );


            return rows.map(
                function(
                    row,
                    index
                ) {

                    const toolUid =
                        String(
                            row.querySelector(
                                ".machine-oee-tool-uid-v1"
                            )?.value
                            || ""
                        ).trim();


                    const toolLife =
                        String(
                            row.querySelector(
                                ".machine-oee-tool-life-v125"
                            )?.value
                            || ""
                        ).trim();


                    const remark =
                        String(
                            row.querySelector(
                                ".machine-oee-tool-remark-v125"
                            )?.value
                            || ""
                        ).trim();


                    const toolPositionCode =
                        String(
                            row.querySelector(
                                ".machine-oee-tool-position-code-v134"
                            )?.value
                            || ""
                        ).trim();

                    return {

                        tool_position:
                            Number(
                                row.dataset
                                    .toolPositionV1
                                || index + 1
                            ),

                        tool_position_code:
                            toolPositionCode,

                        tool_uid:
                            toolUid,

                        tool_life:
                            toolLife,

                        remark:
                            remark
                    };
                }
            );
        };

    /* MACHINE_OEE_TOOL_PERSISTENCE_UI_V5 */

    let machineOeeToolLoadRunBusyV5 =
        false;


    async function machineOeeToolReadApiV5(
        response,
        label
    ) {

        let data = null;


        try {

            data =
                await response.json();

        } catch (_) {

            throw new Error(
                label
                + " returned an invalid response."
            );
        }


        if (
            !response.ok
            ||
            data.success === false
        ) {

            throw new Error(
                data.error
                || label + " failed."
            );
        }


        return data;
    }


    function machineOeeToolTodayLocalV124C() {

        const now =
            new Date();

        const year =
            String(
                now.getFullYear()
            );

        const month =
            String(
                now.getMonth() + 1
            ).padStart(2, "0");

        const day =
            String(
                now.getDate()
            ).padStart(2, "0");

        return (
            year
            + "-"
            + month
            + "-"
            + day
        );
    }


    function machineOeeToolStandaloneContextV124C() {

        const pageContext =
            window.NMTG_MACHINE_OEE_CONTEXT
            || {};


        const machineId =
            Number(
                pageContext.machine_id
                || 0
            );


        const shiftName =
            String(
                document.getElementById(
                    "machine-oee-shift-v1"
                )?.value
                || ""
            ).trim();


        const entryDate =
            String(
                document.getElementById(
                    "oee-ui-date-v58"
                )?.value
                ||
                document.getElementById(
                    "oee-loss-entry-date-v16"
                )?.value
                ||
                machineOeeToolTodayLocalV124C()
            ).trim();


        let operatorMasterId =
            null;


        try {

            if (
                typeof machineOeeActualOperatorIdV1
                === "function"
            ) {

                operatorMasterId =
                    Number(
                        machineOeeActualOperatorIdV1()
                        || 0
                    )
                    || null;
            }

        } catch (_) {

            operatorMasterId =
                null;
        }


        return {
            standalone_tool_entry:
                true,

            machine_id:
                machineId,

            entry_date:
                entryDate,

            shift_name:
                shiftName,

            operator_master_id:
                operatorMasterId
        };
    }


    function machineOeeToolHasEnteredRowsV124C() {

        if (
            typeof window.machineOeeGetToolRowsV1
            !== "function"
        ) {
            return false;
        }


        const rows =
            window.machineOeeGetToolRowsV1();


        return rows.some(
            function(row) {

                return Boolean(
                    String(
                        row?.tool_uid
                        || ""
                    ).trim()
                    ||
                    String(
                        row?.tool_action
                        || ""
                    ).trim()
                    ||
                    String(
                        row?.corner
                        || ""
                    ).trim()
                    ||
                    String(
                        row?.change_reason
                        || ""
                    ).trim()
                    ||
                    String(
                        row?.usage_per_part
                        || ""
                    ).trim()
                );
            }
        );
    }


    async function machineOeeToolSaveStandaloneV124C() {

        const button =
            document.getElementById(
                "machine-oee-tool-save-v124c"
            );

         if (
            button?.dataset
                .saveBusyV124c
            === "1"
        ) {
            return;
        }


        try {

            if (
                !machineOeeToolHasEnteredRowsV124C()
            ) {
                throw new Error(
                    "Enter at least one Tool Entry row before saving."
                );
            }


            const context =
                machineOeeToolStandaloneContextV124C();


            if (
                Number(
                    context.machine_id
                    || 0
                ) <= 0
            ) {
                throw new Error(
                    "Selected machine is not available."
                );
            }


            if (
                context.shift_name !== "Shift 1"
                &&
                context.shift_name !== "Shift 2"
            ) {
                throw new Error(
                    "Please select a valid Shift."
                );
            }


            if (!context.entry_date) {
                throw new Error(
                    "Tool Entry Date is required."
                );
            }


            if (button) {

                button.dataset
                    .saveBusyV124c =
                    "1";

                button.disabled =
                    true;
            }


             const result =
                await machineOeeToolSaveRowsV5(
                    context
                );


            const savedCount =
                Number(
                    result?.saved_count
                    || 0
                );


            if (savedCount <= 0) {
                throw new Error(
                    "No Tool Entry row was saved."
                );
            }


            const batchId =
                String(
                    result?.tool_entry_batch_id
                    || ""
                ).trim();


            const message =
                savedCount
                + " Tool Entry "
                + (
                    savedCount === 1
                    ? "record"
                    : "records"
                )
                + " saved independently from OEE."
                + (
                    batchId
                    ? " Batch: " + batchId
                    : ""
                );


             if (
                typeof showToast
                === "function"
            ) {

                showToast(
                    message,
                    "success"
                );
            }


            await machineOeeToolRenderSavedRowsV5(
                result?.entries || [],
                0
            );

        } catch (error) {

            const message =
                error?.message
                || "Unable to save Tool Entry.";


             if (
                typeof showToast
                === "function"
            ) {

                showToast(
                    message,
                    "error"
                );

            } else if (
                typeof ERP !== "undefined"
                &&
                typeof ERP.toast
                === "function"
            ) {

                ERP.toast(
                    message,
                    "error"
                );
            }

        } finally {

            if (button) {

                button.dataset
                    .saveBusyV124c =
                    "0";

                button.disabled =
                    false;
            }
        }
    }


    function machineOeeToolCurrentRunIdV5() {

        let run = null;


        try {

            run =
                machineOeeActiveRunV1
                || machineOeePendingRunV1
                || null;

        } catch (_) {

            run = null;
        }


        return Number(
            run?.run_id
            || run?.id
            || 0
        );
    }


    async function machineOeeToolSaveRowsV5(
        context
    ) {

        const runId =
            Number(
                context?.run_id
                || 0
            );


        const activityRunId =
            Number(
                context?.activity_run_id
                || 0
            );


        /* OEE_MACHINE_LOSS_TOOLING_V122 */
        const machineLossEntryId =
            Number(
                context?.machine_loss_entry_id
                || 0
            );


        const standaloneToolEntry =
            Boolean(
                context?.standalone_tool_entry
            );


        const providedContexts =
            (runId > 0 ? 1 : 0)
            + (activityRunId > 0 ? 1 : 0)
            + (machineLossEntryId > 0 ? 1 : 0)
            + (standaloneToolEntry ? 1 : 0);


        if (providedContexts !== 1) {

            throw new Error(
                "Valid Tooling transaction context is required."
            );
        }


        if (
            typeof window.machineOeeGetToolRowsV1
            !== "function"
        ) {

            throw new Error(
                "Tool Position collector is not available."
            );
        }


        /* OEE_TOOL_UID_SAVE_GUARD_V118 */

        let collectedRows =
            window.machineOeeGetToolRowsV1();


        const toolHost =
            document.getElementById(
                TOOL_HOST_ID_V1
            );


        const domRows =
            toolHost
                ? Array.from(
                    toolHost.querySelectorAll(
                        ".machine-oee-tool-row-v1"
                    )
                )
                : [];


        for (
            let index = 0;
            index < collectedRows.length;
            index += 1
        ) {

            const toolRow =
                collectedRows[index]
                || {};


            const hasToolData =
                Boolean(
                    String(
                        toolRow.tool_uid
                        || ""
                    ).trim()
                    ||
                    String(
                        toolRow.tool_action
                        || ""
                    ).trim()
                    ||
                    String(
                        toolRow.corner
                        || ""
                    ).trim()
                    ||
                    String(
                        toolRow.change_reason
                        || ""
                    ).trim()
                    ||
                    String(
                        toolRow.usage_per_part
                        || ""
                    ).trim()
                );


            if (!hasToolData) {
                continue;
            }


            const uid =
                String(
                    toolRow.tool_uid
                    || ""
                ).trim();


            const domRow =
                domRows[index]
                || null;


            const uidInput =
                domRow?.querySelector(
                    ".machine-oee-tool-uid-v1"
                )
                || null;


            if (!uid) {

                uidInput?.focus();

                throw new Error(
                    "Tool UID is required for Tool Position "
                    + String(index + 1)
                    + "."
                );
            }


            if (
                domRow?.dataset?.toolUidValidV117
                !== "1"
            ) {

                if (
                    typeof window.machineOeeLookupToolUidV117
                    !== "function"
                ) {

                    throw new Error(
                        "Tool UID validation is not available."
                    );
                }


                const valid =
                    await window.machineOeeLookupToolUidV117(
                        uidInput
                    );


                if (!valid) {

                    uidInput?.focus();

                    throw new Error(
                        "Tool UID "
                        + uid
                        + " is not registered."
                    );
                }
            }
        }


        collectedRows =
            window.machineOeeGetToolRowsV1();


        const payload = {
            tool_rows:
                collectedRows
        };


        if (runId > 0) {

            payload.run_id =
                runId;

        } else if (activityRunId > 0) {

            payload.activity_run_id =
                activityRunId;

        } else if (machineLossEntryId > 0) {

            payload.machine_loss_entry_id =
                machineLossEntryId;

        } else {

            payload.standalone_tool_entry =
                true;

            payload.machine_id =
                Number(
                    context?.machine_id
                    || 0
                );

            payload.entry_date =
                String(
                    context?.entry_date
                    || ""
                ).trim();

            payload.shift_name =
                String(
                    context?.shift_name
                    || ""
                ).trim();

            payload.operator_master_id =
                Number(
                    context?.operator_master_id
                    || 0
                )
                || null;
        }


        const response =
            await fetch(
                "/api/oee-machine/tooling-entries",
                {
                    method:
                        "POST",

                    headers: {
                        "Content-Type":
                            "application/json"
                    },

                    body:
                        JSON.stringify(
                            payload
                        )
                }
            );


        const result =
            await machineOeeToolReadApiV5(
                response,
                "Save Tool entries"
            );


        window.machineOeeLastToolSaveCountV6 =
            Number(
                result?.saved_count
                || 0
            );


        return result;
    }


    async function machineOeeToolRenderSavedRowsV5(
        entries,
        runId
    ) {

        machineOeeToolSyncV1();


        const host =
            document.getElementById(
                TOOL_HOST_ID_V1
            );


        const rowsHost =
            host?.querySelector(
                "#machine-oee-tool-rows-v1"
            );


        if (
            !host
            ||
            !rowsHost
        ) {
            return;
        }


        const savedRows =
            Array.isArray(entries)
            ? entries
            : [];


        const renderRows =
            savedRows.length
            ? savedRows
            : [null];


        rowsHost.innerHTML =
            "";


        for (
            let index = 0;
            index < renderRows.length;
            index += 1
        ) {

            const saved =
                renderRows[index];


            const wrapper =
                document.createElement(
                    "div"
                );


            wrapper.innerHTML =
                machineOeeToolRowHtmlV1(
                    index + 1
                );


            const row =
                wrapper.firstElementChild;


            if (!row) {
                continue;
            }


            rowsHost.appendChild(
                row
            );


            machineOeeToolBindRowV1(
                row,
                host
            );


            if (!saved) {
                continue;
            }


            const uidInput =
                row.querySelector(
                    ".machine-oee-tool-uid-v1"
                );


            const lifeInput =
                row.querySelector(
                    ".machine-oee-tool-life-v125"
                );


            const remarkInput =
                row.querySelector(
                    ".machine-oee-tool-remark-v125"
                );


            if (uidInput) {

                uidInput.value =
                    String(
                        saved.tool_uid
                        || ""
                    );
            }


            if (lifeInput) {

                lifeInput.value =
                    String(
                        saved.tool_life
                        ?? ""
                    );
            }


            if (remarkInput) {

                remarkInput.value =
                    String(
                        saved.remark
                        || ""
                    );
            }


            /*
             * Re-resolve the registered UID after
             * rendering a saved row.
             *
             * This restores Tool Item / Status display
             * and the existing UID validity flag.
             */
            if (
                uidInput
                &&
                String(
                    uidInput.value
                    || ""
                ).trim()
                &&
                typeof window
                    .machineOeeLookupToolUidV117
                    === "function"
            ) {

                await window
                    .machineOeeLookupToolUidV117(
                        uidInput
                    );
            }
        }


        machineOeeToolRenumberV1(
            host
        );
    }

    async function machineOeeToolMaybeLoadRunV5() {

        const runId =
            machineOeeToolCurrentRunIdV5();


        if (runId <= 0) {
            return;
        }


        machineOeeToolSyncV1();


        const host =
            document.getElementById(
                TOOL_HOST_ID_V1
            );


        if (
            host?.dataset
                .toolLoadedRunV5
            === String(runId)
        ) {
            return;
        }


        if (machineOeeToolLoadRunBusyV5) {
            return;
        }


        machineOeeToolLoadRunBusyV5 =
            true;


        try {

            const response =
                await fetch(
                    "/api/oee-machine/tooling-entries"
                    + "?run_id="
                    + encodeURIComponent(
                        runId
                    ),
                    {
                        cache:
                            "no-store"
                    }
                );


            const data =
                await machineOeeToolReadApiV5(
                    response,
                    "Load Tool Position entries"
                );


            await machineOeeToolRenderSavedRowsV5(
                data.entries,
                runId
            );

        } catch (error) {

            console.error(
                "Tool Position restore failed:",
                error
            );

        } finally {

            machineOeeToolLoadRunBusyV5 =
                false;
        }
    }


    window.machineOeeSaveToolRowsV5 =
        machineOeeToolSaveRowsV5;


    window.machineOeeLoadToolRowsV5 =
        machineOeeToolMaybeLoadRunV5;


    /*
     * OEE_TOOL_STANDALONE_UI_V124C:
     * Tool Entry no longer auto-loads rows from an OEE run.
     * Historical run-linked rows remain in the database.
     */


})();

/* MACHINE_OEE_TOOL_ENTRY_V1_END */



/* MACHINE_OEE_FIXED_TOP_BAR_V1 */
(function () {

    let placeholderV1 =
        null;

    let originalTopV1 =
        null;


    function cardV1() {

        return document.querySelector(
            ".oee-machtabs-card-v60"
        );
    }


    function resetV1(card) {

        if (!card) {
            return;
        }


        card.style.position =
            "";

        card.style.top =
            "";

        card.style.left =
            "";

        card.style.width =
            "";

        card.style.zIndex =
            "";

        card.style.marginBottom =
            "";

        card.classList.remove(
            "oee-machine-fixed-top-v1"
        );


        if (
            placeholderV1
            &&
            placeholderV1.parentNode
        ) {

            placeholderV1.remove();
        }


        placeholderV1 =
            null;
    }


    function syncV1() {

        const card =
            cardV1();


        if (!card) {
            return;
        }


        /*
         * Record the card's normal document position once.
         */
        if (
            originalTopV1
            === null
        ) {

            const rect =
                card.getBoundingClientRect();


            originalTopV1 =
                rect.top
                +
                window.scrollY;
        }


        const shouldFix =
            window.scrollY
            >= originalTopV1;


        if (!shouldFix) {

            resetV1(
                card
            );

            return;
        }


        /*
         * Insert a placeholder so the page does not jump
         * when the real card becomes position:fixed.
         */
        if (!placeholderV1) {

            const rect =
                card.getBoundingClientRect();


            placeholderV1 =
                document.createElement(
                    "div"
                );


            placeholderV1.style.height =
                rect.height
                + "px";


            placeholderV1.style.marginBottom =
                getComputedStyle(
                    card
                ).marginBottom;


            card.parentNode.insertBefore(
                placeholderV1,
                card
            );
        }


        /*
         * Keep the fixed bar aligned exactly with its
         * normal content column.
         */
        const reference =
            placeholderV1
            .getBoundingClientRect();


        card.style.position =
            "fixed";

        card.style.top =
            "0";

        card.style.left =
            reference.left
            + "px";

        const availableWidth =
            Math.max(
                320,
                window.innerWidth
                - reference.left
            );


        card.style.setProperty(
            "width",
            Math.min(
                reference.width,
                availableWidth
            )
            + "px",
            "important"
        );

        card.style.zIndex =
            "2000";

        card.style.marginBottom =
            "0";

        card.classList.add(
            "oee-machine-fixed-top-v1"
        );
    }


    window.addEventListener(
        "scroll",
        syncV1,
        {
            passive:
                true
        }
    );


    window.addEventListener(
        "resize",
        function() {

            const card =
                cardV1();


            if (
                card
                &&
                placeholderV1
            ) {

                const reference =
                    placeholderV1
                    .getBoundingClientRect();


                card.style.left =
                    reference.left
                    + "px";

                card.style.width =
                    reference.width
                    + "px";
            }
        }
    );


    window.setTimeout(
        syncV1,
        300
    );

})();


/* OEE_TIME_ARROW_NAV_V68 */

(function () {

    const TIME_FIELD_IDS_V68 = [
        "oee-direct-start-time-v3",
        "oee-direct-stop-time-v3",
        "oee-direct-cycle-hms-v34",
        "oee-direct-load-hms-v34"
    ];


    function getFieldV68(index) {

        if (
            index < 0
            ||
            index >= TIME_FIELD_IDS_V68.length
        ) {
            return null;
        }

        return document.getElementById(
            TIME_FIELD_IDS_V68[index]
        );
    }


    document.addEventListener(
        "keydown",
        function(event) {

            const target =
                event.target;


            if (
                !(target instanceof HTMLInputElement)
            ) {
                return;
            }


            const index =
                TIME_FIELD_IDS_V68.indexOf(
                    target.id
                );


            if (index === -1) {
                return;
            }


            const start =
                target.selectionStart ?? 0;

            const end =
                target.selectionEnd ?? 0;

            const length =
                target.value.length;


            let nextIndex =
                null;


            /*
             * Left Arrow:
             * normal cursor movement inside field.
             * Move to previous field only at beginning.
             */
            if (
                event.key === "ArrowLeft"
            ) {

                if (
                    start !== 0
                    ||
                    end !== 0
                ) {
                    return;
                }

                nextIndex =
                    index - 1;
            }


            /*
             * Right Arrow:
             * normal cursor movement inside field.
             * Move to next field only at end.
             */
            else if (
                event.key === "ArrowRight"
            ) {

                if (
                    start !== length
                    ||
                    end !== length
                ) {
                    return;
                }

                nextIndex =
                    index + 1;
            }


            /*
             * Up / Down always navigate between fields.
             */
            else if (
                event.key === "ArrowUp"
            ) {

                nextIndex =
                    index - 1;
            }


            else if (
                event.key === "ArrowDown"
            ) {

                nextIndex =
                    index + 1;
            }


            else {

                return;
            }


            const nextField =
                getFieldV68(
                    nextIndex
                );


            if (
                !nextField
                ||
                nextField.disabled
                ||
                nextField.readOnly
            ) {
                return;
            }


            event.preventDefault();

            nextField.focus();


            /*
             * Keep cursor position intuitive:
             *
             * moving left/up -> cursor at end
             * moving right/down -> cursor at start
             */
            window.setTimeout(
                function() {

                    const pos =
                        (
                            event.key === "ArrowLeft"
                            ||
                            event.key === "ArrowUp"
                        )
                        ?
                        nextField.value.length
                        :
                        0;


                    try {

                        nextField.setSelectionRange(
                            pos,
                            pos
                        );

                    } catch (_) {
                    }

                },
                0
            );
        }
    );

})();

/* OEE_TIME_ARROW_NAV_V68_END */

/* OEE_TIME_SMART_ENTRY_V69_END */



/* MACHINE_SHIFT_CAPACITY_UI_V71 */

(function () {

    let requestTokenV71 = 0;


    function valueV71(id) {

        return String(
            document.getElementById(
                id
            )?.value
            || ""
        ).trim();
    }


    function numberV71(value) {

        const n =
            Number(value);

        return Number.isFinite(n)
            ? n
            : 0;
    }


    function displayMinutesV71(
        value
    ) {

        const n =
            numberV71(value);

        if (
            Math.abs(
                n - Math.round(n)
            ) < 0.005
        ) {

            return String(
                Math.round(n)
            );
        }

        return n.toFixed(2);
    }


    function ensureHostV71() {

        let host =
            document.getElementById(
                "oee-shift-capacity-v71"
            );


        if (host) {
            return host;
        }


        const duration =
            document.getElementById(
                "machine-oee-shift-duration-v11"
            );


        const box =
            document.querySelector(
                ".machine-shift-timing-v11"
            );


        if (!box) {
            return null;
        }


        host =
            document.createElement(
                "div"
            );


        host.id =
            "oee-shift-capacity-v71";


        host.className =
            "oee-shift-capacity-v71";


        host.innerHTML = `

            <div class="oee-shift-capacity-item-v71">

                <span>
                    Shift
                </span>

                <strong
                    id="oee-shift-capacity-total-v71"
                >
                    -
                </strong>

            </div>


            <div class="oee-shift-capacity-divider-v71">
            </div>


            <div class="oee-shift-capacity-item-v71">

                <span>
                    Used
                </span>

                <strong
                    id="oee-shift-capacity-used-v71"
                >
                    -
                </strong>

            </div>


            <div class="oee-shift-capacity-divider-v71">
            </div>


            <div
                class="
                    oee-shift-capacity-item-v71
                    remaining
                "
            >

                <span>
                    Remaining
                </span>

                <strong
                    id="oee-shift-capacity-remaining-v71"
                >
                    -
                </strong>

            </div>
        `;


        if (
            duration
            &&
            duration.parentNode
        ) {

            duration.parentNode.insertBefore(
                host,
                duration.nextSibling
            );

        } else {

            box.appendChild(
                host
            );
        }


        return host;
    }


    function setEmptyV71() {

        ensureHostV71();


        const total =
            document.getElementById(
                "oee-shift-capacity-total-v71"
            );

        const used =
            document.getElementById(
                "oee-shift-capacity-used-v71"
            );

        const remaining =
            document.getElementById(
                "oee-shift-capacity-remaining-v71"
            );


        if (total) {
            total.textContent = "-";
        }

        if (used) {
            used.textContent = "-";
        }

        if (remaining) {
            remaining.textContent = "-";
        }
    }


    async function refreshV71() {

        const context =
            window.NMTG_MACHINE_OEE_CONTEXT
            || {};


        const machineId =
            Number(
                context.machine_id
                || 0
            );


        const shiftName =
            valueV71(
                "machine-oee-shift-v1"
            );


        const shiftStart =
            valueV71(
                "machine-oee-shift-start-v11"
            );


        const shiftEnd =
            valueV71(
                "machine-oee-shift-end-v11"
            );


        const entryDate =
            valueV71(
                "oee-ui-date-v58"
            );


        ensureHostV71();


        if (
            !machineId
            ||
            !shiftName
            ||
            !shiftStart
            ||
            !shiftEnd
            ||
            !entryDate
        ) {

            setEmptyV71();
            return;
        }


        const token =
            ++requestTokenV71;


        try {

            const params =
                new URLSearchParams({
                    date:
                        entryDate,

                    shift_name:
                        shiftName,

                    shift_start:
                        shiftStart,

                    shift_end:
                        shiftEnd
                });


            const response =
                await fetch(
                    "/api/oee-machine/"
                    +
                    "shift-capacity/"
                    +
                    encodeURIComponent(
                        machineId
                    )
                    +
                    "?"
                    +
                    params.toString(),
                    {
                        cache:
                            "no-store"
                    }
                );


            const data =
                await response.json();


            if (
                token
                !== requestTokenV71
            ) {
                return;
            }


            if (
                !response.ok
                ||
                data.success === false
            ) {

                throw new Error(
                    data.error
                    ||
                    "Unable to load shift capacity."
                );
            }


            const total =
                document.getElementById(
                    "oee-shift-capacity-total-v71"
                );

            const used =
                document.getElementById(
                    "oee-shift-capacity-used-v71"
                );

            const remaining =
                document.getElementById(
                    "oee-shift-capacity-remaining-v71"
                );


            if (total) {

                total.textContent =
                    displayMinutesV71(
                        data.shift_minutes
                    )
                    +
                    " min";
            }


            if (used) {

                used.textContent =
                    displayMinutesV71(
                        data.used_minutes
                    )
                    +
                    " min";
            }


            if (remaining) {

                remaining.textContent =
                    displayMinutesV71(
                        data.remaining_minutes
                    )
                    +
                    " min";
            }


        } catch (_) {

            if (
                token
                === requestTokenV71
            ) {

                setEmptyV71();
            }
        }
    }


    window.machineOeeRefreshShiftCapacityV71 =
        refreshV71;


    


    /*
     * After Complete Operation, give the backend time to
     * finish the existing completion flow, then reload the
     * machine shift capacity.
     */
    document.addEventListener(
        "click",
        function (event) {

            const button =
                event.target?.closest?.(
                    "#machine-oee-complete-btn-v1"
                );


            if (!button) {
                return;
            }


            window.setTimeout(
                refreshV71,
                1200
            );
        },
        true
    );

    /* OEE_API_DEDUP_V80: initial capacity refresh comes from date-ready / shift flow. */


})();

/* MACHINE_SHIFT_CAPACITY_UI_V71_END */



/* OEE_ALL_TIME_TEXT_ENTRY_V79 */

(function () {

    const TIME_IDS_V79 = new Set([
        "oee-direct-start-time-v3",
        "oee-direct-stop-time-v3",
        "oee-loss-start-v16",
        "oee-loss-stop-v16"
    ]);


    function pad2V79(value) {

        return String(value)
            .padStart(2, "0");
    }


    function normalizeV79(value) {

        const raw =
            String(
                value || ""
            ).trim();


        if (!raw) {
            return "";
        }


        /*
         * Normal HH:MM or HH:MM:SS entry.
         */
        if (raw.includes(":")) {

            const parts =
                raw.split(":");


            if (
                parts.length !== 2
                &&
                parts.length !== 3
            ) {
                return null;
            }


            const hh =
                Number(parts[0]);

            const mm =
                Number(parts[1]);

            const ss =
                parts.length === 3
                    ? Number(parts[2])
                    : 0;


            if (
                !Number.isInteger(hh)
                ||
                !Number.isInteger(mm)
                ||
                !Number.isInteger(ss)
                ||
                hh < 0
                ||
                hh > 23
                ||
                mm < 0
                ||
                mm > 59
                ||
                ss < 0
                ||
                ss > 59
            ) {
                return null;
            }


            return (
                pad2V79(hh)
                + ":"
                + pad2V79(mm)
                + ":"
                + pad2V79(ss)
            );
        }


        /*
         * Digits-only operator entry.
         *
         * 8       -> 08:00:00
         * 08      -> 08:00:00
         * 930     -> 09:30:00
         * 0930    -> 09:30:00
         * 08000   -> 08:00:00
         * 93000   -> 09:30:00
         * 190000  -> 19:00:00
         */
        const digits =
            raw.replace(
                /\D/g,
                ""
            );


        if (
            !digits
            ||
            digits.length > 6
        ) {
            return null;
        }


        let hh = 0;
        let mm = 0;
        let ss = 0;


        if (digits.length <= 2) {

            hh =
                Number(digits);
        }


        else if (digits.length <= 4) {

            const value4 =
                digits.padStart(
                    4,
                    "0"
                );

            hh =
                Number(
                    value4.slice(0, 2)
                );

            mm =
                Number(
                    value4.slice(2, 4)
                );
        }


        else if (digits.length === 5) {

            /*
             * First try:
             * 08000 -> 08:00:00
             */

            const directH =
                Number(
                    digits.slice(0, 2)
                );

            const directM =
                Number(
                    digits.slice(2, 4)
                );

            const directS =
                Number(
                    digits.slice(4, 5)
                );


            if (
                directH <= 23
                &&
                directM <= 59
                &&
                directS <= 59
            ) {

                hh = directH;
                mm = directM;
                ss = directS;

            } else {

                /*
                 * Fallback:
                 * 93000 -> 09:30:00
                 */

                const value6 =
                    digits.padStart(
                        6,
                        "0"
                    );

                hh =
                    Number(
                        value6.slice(0, 2)
                    );

                mm =
                    Number(
                        value6.slice(2, 4)
                    );

                ss =
                    Number(
                        value6.slice(4, 6)
                    );
            }
        }


        else {

            hh =
                Number(
                    digits.slice(0, 2)
                );

            mm =
                Number(
                    digits.slice(2, 4)
                );

            ss =
                Number(
                    digits.slice(4, 6)
                );
        }


        if (
            !Number.isInteger(hh)
            ||
            !Number.isInteger(mm)
            ||
            !Number.isInteger(ss)
            ||
            hh < 0
            ||
            hh > 23
            ||
            mm < 0
            ||
            mm > 59
            ||
            ss < 0
            ||
            ss > 59
        ) {
            return null;
        }


        return (
            pad2V79(hh)
            + ":"
            + pad2V79(mm)
            + ":"
            + pad2V79(ss)
        );
    }


    /*
     * Capture the input before the older V20/V34 handlers.
     *
     * Do not format while operator is typing.
     */
    document.addEventListener(
        "input",
        function (event) {

            const input =
                event.target;


            if (
                !(input instanceof HTMLInputElement)
                ||
                !TIME_IDS_V79.has(
                    input.id
                )
            ) {
                return;
            }


            input.setCustomValidity(
                ""
            );


            /*
             * Prevent old smart-format handlers
             * from rewriting the typed value.
             */
            event.stopImmediatePropagation();

        },
        true
    );


    document.addEventListener(
        "focusin",
        function (event) {

            const input =
                event.target;


            if (
                !(input instanceof HTMLInputElement)
                ||
                !TIME_IDS_V79.has(
                    input.id
                )
            ) {
                return;
            }


            input.setAttribute(
                "maxlength",
                "8"
            );

            input.setAttribute(
                "inputmode",
                "numeric"
            );

            input.setAttribute(
                "autocomplete",
                "off"
            );

            input.setAttribute(
                "placeholder",
                "HH:MM:SS"
            );

        },
        true
    );


    document.addEventListener(
        "focusout",
        function (event) {

            const input =
                event.target;


            if (
                !(input instanceof HTMLInputElement)
                ||
                !TIME_IDS_V79.has(
                    input.id
                )
            ) {
                return;
            }


            const raw =
                String(
                    input.value || ""
                ).trim();


            if (!raw) {
                return;
            }


            const normalized =
                normalizeV79(
                    raw
                );


            if (normalized === null) {

                input.setCustomValidity(
                    "Enter valid time in HH:MM:SS format."
                );

                input.reportValidity();

                return;
            }


            input.setCustomValidity(
                ""
            );

            input.value =
                normalized;


            /*
             * Allow existing Cycle/Load sync,
             * KPI preview and save logic to update
             * after normalization.
             */
            input.dispatchEvent(
                new Event(
                    "change",
                    {
                        bubbles: true
                    }
                )
            );

        },
        true
    );


    window.normalizeOeeTimeV79 =
        normalizeV79;

})();

/* OEE_ALL_TIME_TEXT_ENTRY_V79_END */


/* OEE_ACTIVITY_SINGLE_CARD_V81 */

(function () {

    const STORAGE_KEY_V81 =
        "jms_oee_activity_type_v81";


    function currentRunV81() {

        try {

            return (
                machineOeeActiveRunV1
                ||
                machineOeePendingRunV1
                ||
                null
            );

        } catch (_) {

            return null;
        }
    }


    function hasRunV81() {

        const run =
            currentRunV81();

        return Boolean(
            Number(
                run?.run_id
                || run?.id
                || 0
            )
        );
    }


    function jcCardV81() {

        const input =
            document.getElementById(
                "machine-oee-jc-input"
            );

        return input
            ? input.closest(".card")
            : null;
    }


    function headerV81(card) {

        return card?.querySelector(
            ".machine-oee-jc-section-head-v1"
        ) || null;
    }


    function modeLabelV81(mode) {

        if (mode === "TOOL_ROOM") {
            return "Tool Room";
        }

        if (mode === "DEVELOPMENT") {
            return "Development";
        }

        return "Production";
    }


    function createSelectorV81(card) {

        const header =
            headerV81(card);


        if (!header) {
            return null;
        }


        let selector =
            document.getElementById(
                "oee-activity-selector-v81"
            );


        if (selector) {
            return selector;
        }


        /*
         * Remove old Job Card title content.
         */
        header.innerHTML = "";


        selector =
            document.createElement(
                "div"
            );

        selector.id =
            "oee-activity-selector-v81";

        selector.className =
            "oee-activity-selector-v81";


        selector.innerHTML = `
            <button
                type="button"
                id="oee-activity-toggle-v81"
                class="
                    oee-direct-section-title-v3
                    oee-loss-title-toggle-v62
                    oee-activity-toggle-v81
                "
                aria-expanded="false"
            >
                <i
                    id="oee-activity-icon-v81"
                    class="fa fa-industry"
                    aria-hidden="true"
                ></i>

                <span
                    id="oee-activity-label-v81"
                >
                    Production
                </span>

                <i
                    class="
                        fa
                        fa-chevron-down
                        oee-activity-chevron-v81
                    "
                    aria-hidden="true"
                ></i>
            </button>

            <div
                id="oee-activity-menu-v81"
                class="oee-activity-menu-v81"
                hidden
            >
                <button
                    type="button"
                    data-oee-mode-v81="PRODUCTION"
                >
                    <i
                        class="fa fa-cogs"
                        aria-hidden="true"
                        style="color:var(--accent, #2f6397);"
                    ></i>&nbsp;
                    <span>Production</span>
                </button>

                <button
                    type="button"
                    data-oee-mode-v81="TOOL_ROOM"
                >
                    <i
                        class="fa fa-wrench"
                        aria-hidden="true"
                        style="color:var(--accent, #2f6397);"
                    ></i>&nbsp;
                    <span>Tool Room</span>
                </button>

                <button
                    type="button"
                    data-oee-mode-v81="DEVELOPMENT"
                >
                    <i
                        class="fa fa-flask"
                        aria-hidden="true"
                        style="color:var(--accent, #2f6397);"
                    ></i>&nbsp;
                    <span>Development</span>
                </button>
            </div>
        `;


        header.appendChild(
            selector
        );


        return selector;
    }


    function createActivityBodyV81(card) {

        let body =
            document.getElementById(
                "oee-activity-body-v81"
            );


        if (body) {
            return body;
        }


        body =
            document.createElement(
                "div"
            );

        body.id =
            "oee-activity-body-v81";

        body.className =
            "oee-activity-body-v81";

        body.hidden =
            true;


        body.innerHTML = `
            <div
                id="oee-tool-room-options-v81"
                class="oee-activity-options-v81"
                hidden
            >
                <div class="oee-activity-pills-v81">

                    <button
                        type="button"
                        data-activity-v81="Fixture"
                    >
                        Fixture
                    </button>

                    <button
                        type="button"
                        data-activity-v81="Jaw"
                    >
                        Jaw
                    </button>

                    <button
                        type="button"
                        data-activity-v81="Pata"
                    >
                        Pata
                    </button>

                    <button
                        type="button"
                        data-activity-v81="Rollerpin"
                    >
                        Rollerpin
                    </button>

                    <button
                        type="button"
                        data-activity-v81="Tool Modification"
                    >
                        Tool Modification
                    </button>

                    <button
                        type="button"
                        data-activity-v81="Other"
                    >
                        Other
                    </button>

                </div>
            </div>


            <div
                id="oee-development-options-v81"
                class="oee-activity-options-v81"
                hidden
            >
                <div class="oee-activity-pills-v81">

                    <button
                        type="button"
                        data-activity-v81="NPD"
                    >
                        NPD
                    </button>

                    <button
                        type="button"
                        data-activity-v81="Job Trial"
                    >
                        Job Trial
                    </button>

                    <button
                        type="button"
                        data-activity-v81="Other"
                    >
                        Other
                    </button>

                </div>
            </div>


            <div
                id="oee-activity-reason-wrap-v81"
                class="oee-activity-reason-v81"
                hidden
            >
                <label
                    for="oee-activity-reason-v81"
                >
                    Reason
                </label>

                <input
                    id="oee-activity-reason-v81"
                    type="text"
                    autocomplete="off"
                    placeholder="Enter reason"
                >
            </div>

            <div id="oee-activity-toolroom-wrap-v134" class="oee-activity-reason-v81" hidden>
                <label for="oee-activity-itemname-v134">Item Name</label>
                <input id="oee-activity-itemname-v134" type="text" autocomplete="off" placeholder="Item name">

                <label for="oee-activity-itemqty-v134" style="margin-top:8px;">Qty</label>
                <input id="oee-activity-itemqty-v134" type="number" min="0" step="1" autocomplete="off" placeholder="Qty">

                <label for="oee-activity-operation-v134" style="margin-top:8px;">Operation</label>
                <input id="oee-activity-operation-v134" type="text" autocomplete="off" placeholder="e.g. CNC 1st">
            </div>


            
        `;


        const header =
            headerV81(card);


        if (
            header
            &&
            header.nextSibling
        ) {

            card.insertBefore(
                body,
                header.nextSibling
            );

        } else {

            card.appendChild(
                body
            );
        }


        return body;
    }


    function productionElementsV81(
        card
    ) {

        const body =
            document.getElementById(
                "oee-activity-body-v81"
            );

        const header =
            headerV81(card);


        return Array.from(
            card.children
        ).filter(
            function (element) {

                return (
                    element !== header
                    &&
                    element !== body
                );
            }
        );
    }


    function setProductionVisibleV81(
        card,
        visible
    ) {

        const elements =
            productionElementsV81(
                card
            );


        for (const element of elements) {

            if (visible) {

                if (
                    element.dataset
                        .oeeOldDisplayV81
                    !== undefined
                ) {

                    element.style.display =
                        element.dataset
                            .oeeOldDisplayV81;

                    delete element.dataset
                        .oeeOldDisplayV81;

                } else {

                    element.style.display =
                        "";
                }

            } else {

                if (
                    element.dataset
                        .oeeOldDisplayV81
                    === undefined
                ) {

                    element.dataset
                        .oeeOldDisplayV81 =
                        element.style.display
                        || "";
                }

                element.style.display =
                    "none";
            }
        }
    }


    function selectedModeV81() {

        return (
            window
                .machineOeeActivityModeV81
            ||
            "PRODUCTION"
        );
    }


    function closeMenuV81() {

        const menu =
            document.getElementById(
                "oee-activity-menu-v81"
            );

        const toggle =
            document.getElementById(
                "oee-activity-toggle-v81"
            );

        const chevron =
            document.querySelector(
                ".oee-activity-chevron-v81"
            );


        if (menu) {
            menu.hidden = true;
        }


        if (toggle) {

            toggle.setAttribute(
                "aria-expanded",
                "false"
            );
        }


        if (chevron) {

            chevron.classList.remove(
                "fa-chevron-up"
            );

            chevron.classList.add(
                "fa-chevron-down"
            );
        }
    }


    function clearActivitySelectionV81() {

        document.querySelectorAll(
            "[data-activity-v81]"
        ).forEach(
            function (button) {

                button.classList.remove(
                    "selected"
                );
            }
        );


        const reasonWrap =
            document.getElementById(
                "oee-activity-reason-wrap-v81"
            );

        const reason =
            document.getElementById(
                "oee-activity-reason-v81"
            );


        if (reasonWrap) {
            reasonWrap.hidden = true;
        }


        if (reason) {

            reason.value = "";
            reason.required = false;
        }


        window.machineOeeSelectedActivityV81 =
            "";
    }


    function applyModeV81(
        requestedMode
    ) {

        const card =
            jcCardV81();


        if (!card) {
            return;
        }


        let mode =
            requestedMode
            || "PRODUCTION";


        /*
         * Existing running JC remains Production.
         */
        if (hasRunV81()) {
            mode = "PRODUCTION";
        }


        window.machineOeeActivityModeV81 =
            mode;


        const label =
            document.getElementById(
                "oee-activity-label-v81"
            );

        const activityBody =
            document.getElementById(
                "oee-activity-body-v81"
            );

        const toolRoom =
            document.getElementById(
                "oee-tool-room-options-v81"
            );

        const development =
            document.getElementById(
                "oee-development-options-v81"
            );


        if (label) {

            label.textContent =
                modeLabelV81(
                    mode
                );
        }


        const icon =
            document.getElementById(
                "oee-activity-icon-v81"
            );


        if (icon) {

            icon.className =
                "fa "
                +
                (
                    mode === "TOOL_ROOM"
                        ? "fa-wrench"
                        :
                    mode === "DEVELOPMENT"
                        ? "fa-flask"
                        :
                        "fa-cogs"
                );
        }


        const production =
            mode === "PRODUCTION";


        setProductionVisibleV81(
            card,
            production
        );


        if (activityBody) {

            activityBody.hidden =
                production;
        }


        if (toolRoom) {

            toolRoom.hidden =
                mode !== "TOOL_ROOM";
        }


        if (development) {

            development.hidden =
                mode !== "DEVELOPMENT";
        }


        clearActivitySelectionV81();


        if (!hasRunV81()) {

            sessionStorage.setItem(
                STORAGE_KEY_V81,
                mode
            );
        }


        closeMenuV81();
    }


    function wireV81() {

        const toggle =
            document.getElementById(
                "oee-activity-toggle-v81"
            );

        const menu =
            document.getElementById(
                "oee-activity-menu-v81"
            );


        if (
            toggle
            &&
            toggle.dataset.wiredV81
            !== "1"
        ) {

            toggle.dataset.wiredV81 =
                "1";


            toggle.addEventListener(
                "click",
                function () {

                    if (hasRunV81()) {
                        return;
                    }


                    const opening =
                        Boolean(
                            menu?.hidden
                        );


                    if (menu) {

                        menu.hidden =
                            !opening;
                    }


                    toggle.setAttribute(
                        "aria-expanded",
                        opening
                            ? "true"
                            : "false"
                    );


                    const chevron =
                        toggle.querySelector(
                            ".oee-activity-chevron-v81"
                        );


                    if (chevron) {

                        chevron.classList.toggle(
                            "fa-chevron-down",
                            !opening
                        );

                        chevron.classList.toggle(
                            "fa-chevron-up",
                            opening
                        );
                    }
                }
            );
        }


        document.querySelectorAll(
            "[data-oee-mode-v81]"
        ).forEach(
            function (button) {

                if (
                    button.dataset.wiredV81
                    === "1"
                ) {
                    return;
                }


                button.dataset.wiredV81 =
                    "1";


                button.addEventListener(
                    "click",
                    function () {

                        applyModeV81(
                            button.dataset
                                .oeeModeV81
                        );
                    }
                );
            }
        );


        document.querySelectorAll(
            "[data-activity-v81]"
        ).forEach(
            function (button) {

                if (
                    button.dataset
                        .activityWiredV81
                    === "1"
                ) {
                    return;
                }


                button.dataset
                    .activityWiredV81 =
                    "1";


                button.addEventListener(
                    "click",
                    function () {

                        document.querySelectorAll(
                            "[data-activity-v81]"
                        ).forEach(
                            function (other) {

                                other.classList.remove(
                                    "selected"
                                );
                            }
                        );


                        button.classList.add(
                            "selected"
                        );


                        const value =
                            String(
                                button.dataset
                                    .activityV81
                                || ""
                            );


                        window
                            .machineOeeSelectedActivityV81 =
                            value;


                        const reasonWrap =
                            document.getElementById(
                                "oee-activity-reason-wrap-v81"
                            );

                        const reason =
                            document.getElementById(
                                "oee-activity-reason-v81"
                            );


                        const isOther =
                            value === "Other";


                        if (reasonWrap) {

                            reasonWrap.hidden =
                                !isOther;
                        }


                        if (reason) {

                            reason.required =
                                isOther;

                            if (!isOther) {
                                reason.value = "";
                            }

                            if (isOther) {
                                reason.focus();
                            }
                        }
                    }
                );
            }
        );
    }


    function initV81() {

        const card =
            jcCardV81();


        if (!card) {
            return;
        }


        const alreadyBuilt =
            Boolean(
                document.getElementById(
                    "oee-activity-selector-v81"
                )
                &&
                document.getElementById(
                    "oee-activity-body-v81"
                )
            );


        createSelectorV81(
            card
        );

        createActivityBodyV81(
            card
        );

        wireV81();


        /*
         * Important:
         * MutationObserver may call init repeatedly.
         * Do not re-apply mode every time because
         * applyModeV81 closes the open dropdown.
         */
        if (alreadyBuilt) {

            if (hasRunV81()) {

                const currentMode =
                    selectedModeV81();

                if (
                    currentMode !== "PRODUCTION"
                ) {

                    applyModeV81(
                        "PRODUCTION"
                    );
                }
            }

            return;
        }


        if (
            hasRunV81()
        ) {

            applyModeV81(
                "PRODUCTION"
            );

            return;
        }


        if (
            !window
                .machineOeeActivityModeV81
        ) {

            const saved =
                sessionStorage.getItem(
                    STORAGE_KEY_V81
                );


            if (
                saved === "PRODUCTION"
                ||
                saved === "TOOL_ROOM"
                ||
                saved === "DEVELOPMENT"
            ) {

                window
                    .machineOeeActivityModeV81 =
                    saved;

            } else {

                window
                    .machineOeeActivityModeV81 =
                    "PRODUCTION";
            }
        }


        applyModeV81(
            selectedModeV81()
        );
    }


    const observerV81 =
        new MutationObserver(
            function () {

                window.clearTimeout(
                    initV81._timer
                );


                initV81._timer =
                    window.setTimeout(
                        initV81,
                        80
                    );
            }
        );


    observerV81.observe(
        document.body,
        {
            childList: true,
            subtree: true
        }
    );


    window.machineOeeApplyActivityModeV81 =
        applyModeV81;


    window.setTimeout(
        initV81,
        120
    );

    window.setTimeout(
        initV81,
        700
    );



/* OEE_ACTIVITY_DB_MASTER_V84 */

let oeeActivityMasterV84 = null;
let oeeActivityMasterPromiseV84 = null;


/*
 * Read Tool Room + Development master
 * from DB through the new read-only API.
 */
async function loadActivityMasterV84() {

    if (oeeActivityMasterV84) {
        return oeeActivityMasterV84;
    }


    if (oeeActivityMasterPromiseV84) {
        return oeeActivityMasterPromiseV84;
    }


    oeeActivityMasterPromiseV84 =
        fetch(
            "/api/oee-machine/activity-master",
            {
                cache: "no-store"
            }
        )
        .then(
            async function(response) {

                const data =
                    await response.json();


                if (
                    !response.ok
                    ||
                    data.success === false
                ) {

                    throw new Error(
                        data.error
                        || "Unable to load activity master."
                    );
                }


                oeeActivityMasterV84 = {
                    TOOL_ROOM:
                        Array.isArray(
                            data.tool_room
                        )
                            ? data.tool_room
                            : [],

                    DEVELOPMENT:
                        Array.isArray(
                            data.development
                        )
                            ? data.development
                            : []
                };


                return oeeActivityMasterV84;
            }
        )
        .finally(
            function() {

                oeeActivityMasterPromiseV84 =
                    null;
            }
        );


    return oeeActivityMasterPromiseV84;
}


/*
 * Escape DB text before adding it to HTML.
 */
function activityEscapeV84(value) {

    return String(
        value
        ?? ""
    )
    .replaceAll(
        "&",
        "&amp;"
    )
    .replaceAll(
        "<",
        "&lt;"
    )
    .replaceAll(
        ">",
        "&gt;"
    )
    .replaceAll(
        '"',
        "&quot;"
    )
    .replaceAll(
        "'",
        "&#039;"
    );
}


/*
 * Find the currently-visible V81 activity pill
 * container without depending on hard-coded names.
 */
function activityVisiblePillGridV84() {

    const body =
        document.getElementById(
            "oee-activity-body-v81"
        );


    if (!body) {
        return null;
    }


    const grids =
        Array.from(
            body.querySelectorAll(
                ".oee-activity-pills-v81"
            )
        );


    return (
        grids.find(
            function(grid) {

                const parent =
                    grid.parentElement;


                return (
                    parent
                    &&
                    window.getComputedStyle(
                        parent
                    ).display !== "none"
                );
            }
        )
        ||
        grids[0]
        ||
        null
    );
}


/*
 * Render DB activities as the existing V81 pills.
 */
async function renderActivityMasterV84(
    mode
) {

    if (
        mode !== "TOOL_ROOM"
        &&
        mode !== "DEVELOPMENT"
    ) {
        return;
    }


    const master =
        await loadActivityMasterV84();


    const rows =
        master[mode]
        || [];


    const grid =
        activityVisiblePillGridV84();


    if (!grid) {
        return;
    }


    grid.innerHTML =
        rows
        .map(
            function(row) {

                const id =
                    Number(
                        row.id
                        || 0
                    );


                const code =
                    activityEscapeV84(
                        row.activity_code
                    );


                const name =
                    activityEscapeV84(
                        row.activity_name
                    );


                const remarksRequired =
                    row.remarks_required
                        ? "1"
                        : "0";


                /* OEE_ACTIVITY_SELECTION_PERSIST_V90 */

                const savedSelection =
                    window
                        .machineOeeActivitySelectionStateV90
                    || {};


                const selectedClass =
                    (
                        String(
                            savedSelection.mode
                            || ""
                        ) === String(mode)
                        &&
                        Number(
                            savedSelection.activity_master_id
                            || 0
                        ) === id
                    )
                    ? " selected"
                    : "";


                return `

                    <button
                        type="button"

                        class="oee-activity-pill-v81${selectedClass}"

                        data-activity-master-id-v84="${id}"

                        data-activity-code-v81="${code}"

                        data-remarks-required-v84="${remarksRequired}"
                    >
                        ${name}
                    </button>
                `;
            }
        )
        .join("");
}


/*
 * Whenever V81 mode changes,
 * replace static pills with DB master pills.
 */
const applyModeV81BaseV84 =
    applyModeV81;


applyModeV81 =
    function applyModeWithDbMasterV84(
        mode
    ) {

        applyModeV81BaseV84(
            mode
        );


        if (
            mode === "TOOL_ROOM"
            ||
            mode === "DEVELOPMENT"
        ) {

            renderActivityMasterV84(
                mode
            )
            .catch(
                function(error) {

                    console.error(
                        "Activity master load failed:",
                        error
                    );
                }
            );
        }
    };


/*
 * Preserve the current V81 pill-selection UX,
 * including the Other -> Reason field rule,
 * but now use remarks_required from DB.
 */
document.addEventListener(
    "click",
    function(event) {

        const pill =
            event.target.closest(
                ".oee-activity-pill-v81"
            );


        if (!pill) {
            return;
        }


        const body =
            document.getElementById(
                "oee-activity-body-v81"
            );


        if (!body) {
            return;
        }


        window.machineOeeActivitySelectionStateV90 = {
            mode:
                (
                    typeof selectedModeV81
                    === "function"
                )
                ? selectedModeV81()
                : "",

            activity_master_id:
                Number(
                    pill.dataset
                        .activityMasterIdV84
                    || 0
                ),

            activity_code:
                String(
                    pill.dataset
                        .activityCodeV81
                    || ""
                ).trim(),

            activity_name:
                String(
                    pill.textContent
                    || ""
                ).trim(),

            remarks_required:
                pill.dataset
                    .remarksRequiredV84
                    === "1"
        };


        body
        .querySelectorAll(
            ".oee-activity-pill-v81"
        )
        .forEach(
            function(button) {

                button.classList.remove(
                    "selected"
                );
            }
        );


        pill.classList.add(
            "selected"
        );


        const reasonWrap =
            document.getElementById(
                "oee-activity-reason-wrap-v81"
            );


        const reasonInput =
            document.getElementById(
                "oee-activity-reason-v81"
            );


        if (
            !reasonWrap
            ||
            !reasonInput
        ) {
            return;
        }


        const required =
            pill.dataset
                .remarksRequiredV84
            === "1";


        reasonWrap.hidden =
            !required;


        reasonInput.required =
            required;


        if (!required) {

            reasonInput.value =
                "";
        }
    },
    true
);




/* OEE_ACTIVITY_SELECTION_BRIDGE_V89 */

/*
 * Expose the current Tool Room / Development selection
 * to the existing no-JC Start/Stop/Loss save flow.
 *
 * Production remains the default when no non-production
 * activity is selected.
 */
window.machineOeeGetActivitySelectionV89 =
    function() {

        const mode =
            (
                typeof selectedModeV81
                === "function"
            )
            ?
            selectedModeV81()
            :
            "PRODUCTION";


        const pill =
            document.querySelector(
                "#oee-activity-body-v81 "
                + ".oee-activity-pill-v81.selected"
            );


        const reasonInput =
            document.getElementById(
                "oee-activity-reason-v81"
            );


        const activityMasterId =
            pill
            ?
            Number(
                pill.dataset
                    .activityMasterIdV84
                || 0
            )
            :
            0;


        const remarksRequired =
            Boolean(
                pill
                &&
                pill.dataset
                    .remarksRequiredV84
                    === "1"
            );


        return {
            mode:
                mode,

            activity_master_id:
                activityMasterId,

            activity_code:
                pill
                ?
                String(
                    pill.dataset
                        .activityCodeV81
                    || ""
                ).trim()
                :
                "",

            activity_name:
                pill
                ?
                String(
                    pill.textContent
                    || ""
                ).trim()
                :
                "",

            remarks_required:
                remarksRequired,

            remarks:
                reasonInput
                ?
                String(
                    reasonInput.value
                    || ""
                ).trim()
                :
                "",

            item_name:
                String(
                    document.getElementById("oee-activity-itemname-v134")?.value
                    || ""
                ).trim(),

            item_qty:
                String(
                    document.getElementById("oee-activity-itemqty-v134")?.value
                    || ""
                ).trim(),

            operation_name:
                String(
                    document.getElementById("oee-activity-operation-v134")?.value
                    || ""
                ).trim()
        };
    };


/* OEE_ACTIVITY_DB_MASTER_V84_END */

})();





/* OEE_ACTIVITY_SINGLE_CARD_V81_END */



/* OEE_TOOL_SAVE_MESSAGE_V6
 *
 * Activity/no-JC save feedback now reports the actual number
 * of Tool Position records persisted by Tooling V5.
 *
 * No database logic is changed here.
 */
/* OEE_TOOL_SAVE_MESSAGE_V6_END */



/* MACHINE_OEE_TOOL_SAVE_BUTTON_BOTTOM_V7_END
 *
 * Tool Room / Development layout:
 *
 * Losses
 * Tool Position
 * Save Losses
 *
 * Save logic and database behavior are unchanged.
 */



/* MACHINE_SHIFT_CAPACITY_ACTIVITY_UI_V94_END
 *
 * After Tool Room / Development Save Losses:
 * refresh Shift Used / Remaining immediately.
 *
 * No save or database logic changed.
 */



/* OEE_SELECTED_MACHINE_SUPERVISOR_UI_V98
 *
 * Selected machine Zone Supervisor is displayed
 * as a read-only field below Operator Code.
 *
 * Source:
 * oee_machines.zone_supervisor_name
 */
/* OEE_SELECTED_MACHINE_SUPERVISOR_UI_V98_END */



/* OEE_ZONE_SUPERVISOR_COMPACT_UI_V100
 *
 * Selected machine supervisor is displayed as
 * compact information below the Operator row.
 *
 * It is not an editable input field.
 */
/* OEE_ZONE_SUPERVISOR_COMPACT_UI_V100_END */



/* OEE_FOCUS_STEAL_FIX_V107
 *
 * Prevent hidden / irrelevant Job Card autofocus from
 * stealing focus from Tooling and other operator controls.
 *
 * Production JC autofocus remains available when no other
 * editable control is active.
 */
/* OEE_FOCUS_STEAL_FIX_V107_END */



/* OEE_TOOL_DOM_ANCHOR_FIX_V108
 *
 * Fixed unstable NO-JC Tool Position anchor.
 *
 * Previous:
 * actions.previousElementSibling
 *
 * Problem:
 * after Tool insertion, that element became Tool itself.
 *
 * Final:
 * Save Losses actions container is the stable anchor.
 *
 * Order:
 * Losses -> Tool Position -> Save Losses
 */
/* OEE_TOOL_DOM_ANCHOR_FIX_V108_END */



/* OEE_CYCLE_LOAD_TIME_ENTRY_V111
 *
 * Cycle Time and Load / Unload Time now follow
 * the same operator text-entry behaviour as
 * Start / End Time.
 *
 * No formatting occurs while typing.
 * Normalization occurs on commit/blur.
 *
 * Existing V34 minute/second synchronization,
 * persistence and OEE calculations are retained.
 */
/* OEE_CYCLE_LOAD_TIME_ENTRY_V111_END */







/* =========================================================
   OEE_OPERATOR_TOOL_UID_LOOKUP_V117

   Operator enters/scans a registered physical Tool UID.

   UID
     -> oee_tool_uid
     -> oee_tool_master
     -> Tool Item Code + Tool Name

   Dynamic Tool Position rows are supported through
   event delegation.
   ========================================================= */

(function () {

    function machineOeeClearToolUidV117(
        row
    ) {

        if (!row) {
            return;
        }


        row.dataset.toolUidValidV117 =
            "0";

        row.dataset.toolUidSerialV117 =
            "";

        row.dataset.toolMasterIdV117 =
            "";

        row.dataset.toolItemCodeV117 =
            "";

        row.dataset.toolItemNameV117 =
            "";


        const info =
            row.querySelector(
                ".machine-oee-tool-uid-info-v117"
            );

        const error =
            row.querySelector(
                ".machine-oee-tool-uid-error-v117"
            );


        if (info) {
            info.hidden = true;
        }


        if (error) {

            error.hidden = true;
            error.textContent = "";
        }


        const code =
            row.querySelector(
                ".machine-oee-tool-uid-code-v117"
            );

        const name =
            row.querySelector(
                ".machine-oee-tool-uid-name-v117"
            );

        const status =
            row.querySelector(
                ".machine-oee-tool-uid-status-v117"
            );


        if (code) {
            code.textContent = "";
        }


        if (name) {

            if (
                "value"
                in name
            ) {

                name.value = "";

            } else {

                name.textContent = "";
            }
        }


        if (status) {
            status.textContent = "";
        }
    }


    function machineOeeShowToolUidErrorV117(
        row,
        message
    ) {

        machineOeeClearToolUidV117(
            row
        );


        const error =
            row?.querySelector(
                ".machine-oee-tool-uid-error-v117"
            );


        if (error) {

            error.textContent =
                message
                || "Tool UID not registered.";

            error.hidden = false;
        }
    }


    async function machineOeeLookupToolUidV117(
        input
    ) {

        if (!input) {
            return false;
        }


        const row =
            input.closest(
                ".machine-oee-tool-row-v1"
            );


        if (!row) {
            return false;
        }


        const uid =
            String(
                input.value
                || ""
            ).trim();


        machineOeeClearToolUidV117(
            row
        );


        if (!uid) {
            return false;
        }


        input.classList.add(
            "is-checking-v117"
        );


        try {

            const response =
                await fetch(
                    "/api/oee-machine/"
                    + "tool-uid/lookup"
                    + "?uid="
                    + encodeURIComponent(
                        uid
                    )
                );


            const data =
                await response.json();


            if (
                !response.ok
                ||
                !data.success
                ||
                !data.tool
            ) {

                throw new Error(
                    data.error
                    ||
                    "Tool UID not registered."
                );
            }


            const tool =
                data.tool;


            input.value =
                String(
                    tool.tool_uid
                    || uid
                ).trim();


            row.dataset.toolUidValidV117 =
                "1";

            row.dataset.toolUidSerialV117 =
                String(
                    tool.uid_serial
                    || ""
                );

            row.dataset.toolMasterIdV117 =
                String(
                    tool.tool_master_id
                    || ""
                );

            row.dataset.toolItemCodeV117 =
                String(
                    tool.tool_item_code
                    || ""
                );

            row.dataset.toolItemNameV117 =
                String(
                    tool.tool_item_name
                    || ""
                );


            const info =
                row.querySelector(
                    ".machine-oee-tool-uid-info-v117"
                );

            const code =
                row.querySelector(
                    ".machine-oee-tool-uid-code-v117"
                );

            const name =
                row.querySelector(
                    ".machine-oee-tool-uid-name-v117"
                );

            const status =
                row.querySelector(
                    ".machine-oee-tool-uid-status-v117"
                );


            if (code) {

                code.textContent =
                    (
                        "Item: "
                        + (
                            tool.tool_item_code
                            || "-"
                        )
                    );
            }


            if (name) {

                if (
                    "value"
                    in name
                ) {

                    name.value =
                        tool.tool_item_name
                        || "";

                } else {

                    name.textContent =
                        tool.tool_item_name
                        || "";
                }
            }


            if (status) {

                status.textContent =
                    (
                        "Status: "
                        + (
                            tool.status
                            || "-"
                        )
                    );
            }


            if (info) {
                info.hidden = false;
            }


            return true;


        } catch (error) {

            machineOeeShowToolUidErrorV117(
                row,
                error.message
                ||
                "Tool UID not registered."
            );


            return false;


        } finally {

            input.classList.remove(
                "is-checking-v117"
            );
        }
    }


    /*
     * If operator edits an already validated UID,
     * immediately clear the old Tool Item relation.
     */
    document.addEventListener(
        "input",
        function (event) {

            const input =
                event.target?.closest?.(
                    ".machine-oee-tool-uid-v1"
                );


            if (!input) {
                return;
            }


            const row =
                input.closest(
                    ".machine-oee-tool-row-v1"
                );


            if (!row) {
                return;
            }


            machineOeeClearToolUidV117(
                row
            );
        },
        true
    );


    /*
     * Lookup when operator leaves UID field.
     */
    document.addEventListener(
        "blur",
        function (event) {

            const input =
                event.target?.closest?.(
                    ".machine-oee-tool-uid-v1"
                );


            if (!input) {
                return;
            }


            machineOeeLookupToolUidV117(
                input
            );
        },
        true
    );


    /*
     * Scanner / keyboard:
     * pressing Enter validates immediately.
     */
    document.addEventListener(
        "keydown",
        function (event) {

            const input =
                event.target?.closest?.(
                    ".machine-oee-tool-uid-v1"
                );


            if (!input) {
                return;
            }


            if (
                event.key
                !== "Enter"
            ) {
                return;
            }


            event.preventDefault();


            machineOeeLookupToolUidV117(
                input
            );
        },
        true
    );


    /*
     * Expose lookup for future save validation.
     */
    window.machineOeeLookupToolUidV117 =
        machineOeeLookupToolUidV117;

})();


/* OEE_OPERATOR_TOOL_UID_LOOKUP_V117_END */


/* OEE_TOOL_UID_SAVE_GUARD_V118_END */


/* OEE_PRODUCTION_SAVE_LOSSES_TOOLING_V119_END */


/* OEE_TOOL_NAME_TEXTBOX_V129 */


/* TOOLROOM_FIELDS_VISIBILITY_V134 */
(function () {
    function toggleToolroomFieldsV134() {
        try {
            const label = document.getElementById("oee-activity-label-v81");
            const wrap = document.getElementById("oee-activity-toolroom-wrap-v134");
            if (!wrap) return;
            const text = String(label?.textContent || "").trim().toLowerCase();
            const on = text === "tool room" || text === "development";
            wrap.hidden = !on;
        } catch (e) {}
    }
    document.addEventListener("click", toggleToolroomFieldsV134, true);
    document.addEventListener("change", toggleToolroomFieldsV134, true);
    setInterval(toggleToolroomFieldsV134, 800);
})();


/* COMBINED_SETUP_DRAFT1_UI_V1_START */
/* COMBINED_SETUP_REMOVED_V1 */
window.machineOeeCombinedSetupSelectedProcessesV1 = null;
window.machineOeeCombinedSetupDraftV1Payload = function () {

    /*
     * COMBINED_SETUP_RESTORED_V1
     *
     * Two or more processes picked in the Process / Setup
     * dropdown is a Combined Setup. The server already
     * validates the list against the saved route and closes
     * the whole span on completion, so the page only has to
     * hand it the names.
     *
     * One name is an ordinary single run, so return null and
     * let the existing path handle it.
     */
    try {

        if (
            typeof machineOeeProcessChangeSelectionsV1
            !== "function"
        ) {
            return null;
        }


        var sel =
            machineOeeProcessChangeSelectionsV1();


        var list =
            (sel && Array.isArray(sel.change_current))
                ? sel.change_current
                : [];


        var out = [];


        for (var i = 0; i < list.length; i++) {

            var n = String(list[i] || "").trim();

            if (n && out.indexOf(n) < 0) {
                out.push(n);
            }
        }


        return (out.length >= 2) ? out : null;

    } catch (_) {
        return null;
    }
};
/* COMBINED_SETUP_DRAFT1_UI_V1_END */


/* REJECT_AT_UI_V1_START */
(function () {
    "use strict";

    function rejectAtField() {
        return document.getElementById(
            "oee-direct-reject-at-field-v1"
        );
    }

    function rejectAtSelect() {
        return document.getElementById(
            "machine-oee-reject-at-v1"
        );
    }

    function esc(value) {
        return String(value ?? "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;");
    }

    function renderRejectAt(span) {

        const field = rejectAtField();
        const sel = rejectAtSelect();

        if (!field || !sel) {
            return;
        }

        if (
            !Array.isArray(span)
            ||
            span.length < 2
        ) {
            field.style.display = "none";
            sel.innerHTML =
                '<option value="">Select operation</option>';
            return;
        }

        const previous = sel.value;

        let html =
            '<option value="">Select operation</option>';

        span.forEach(function (name) {
            const safe = esc(name);
            html +=
                '<option value="' + safe + '">'
                + safe
                + '</option>';
        });

        sel.innerHTML = html;

        if (previous) {
            sel.value = previous;
        }

        field.style.display = "";
    }

    /*
     * Reads the combined setup's full operation list from the
     * completion context. Returns null for a single setup.
     */
    window.machineOeeRejectAtEnsureV1 =
        async function (run) {

            try {

                const runId =
                    run?.run_id
                    || run?.id
                    || null;

                if (!runId) {
                    return null;
                }

                const response =
                    await fetch(
                        "/api/oee-machine/run/"
                        + encodeURIComponent(runId)
                        + "/completion-context",
                        { cache: "no-store" }
                    );

                const data =
                    await response.json();

                const span =
                    data?.card?.combined_span_processes
                    || null;

                renderRejectAt(span);

                return span;

            } catch (_) {
                return null;
            }
        };

    /*
     * Reveal the dropdown as soon as a rejection quantity is
     * typed, so Complete is not blocked on the first press.
     */
    document.addEventListener(
        "input",
        function (event) {

            if (
                event.target?.id
                !==
                "machine-oee-rejected-qty-v1"
            ) {
                return;
            }

            const qty =
                Number(event.target.value || 0);

            if (qty > 0) {

                const run =
                    (
                        typeof machineOeePendingRunV1
                        !== "undefined"
                    )
                    ? machineOeePendingRunV1
                    : null;

                if (run) {
                    window.machineOeeRejectAtEnsureV1(run);
                }

            } else {

                const field = rejectAtField();

                if (field) {
                    field.style.display = "none";
                }
            }
        }
    );

})();
/* REJECT_AT_UI_V1_END */


/* OEE_ENTRY_ENTER_NAV_V1_START */
/*
 * Enter moves to the next field inside the OEE Entry panel.
 * Shift+Enter moves back.
 *
 * Scope is limited to #machine-oee-direct-entry-v3 so the JC
 * scan box and barcode scanners keep their own Enter behaviour.
 *
 * Bubble phase + defaultPrevented check means any existing
 * Enter handler (operator name autocomplete) still wins.
 */
(function () {
    "use strict";

    const ROOT_ID = "machine-oee-direct-entry-v3";

    const FIELD_SELECTOR =
        "input:not([type=hidden]),select,textarea";

    function usable(el) {

        if (!el || el.disabled || el.readOnly) {
            return false;
        }

        const type =
            String(el.type || "").toLowerCase();

        if (
            type === "hidden"
            || type === "button"
            || type === "submit"
            || type === "reset"
        ) {
            return false;
        }

        if (el.tabIndex === -1) {
            return false;
        }

        // collapsed or hidden section
        if (
            !el.offsetParent
            && el.offsetWidth === 0
            && el.offsetHeight === 0
        ) {
            return false;
        }

        return true;
    }

    document.addEventListener(
        "keydown",
        function (event) {

            if (event.key !== "Enter") {
                return;
            }

            if (
                event.defaultPrevented
                || event.ctrlKey
                || event.altKey
                || event.metaKey
                || event.isComposing
            ) {
                return;
            }

            const target = event.target;

            if (!target || !target.closest) {
                return;
            }

            const root =
                target.closest("#" + ROOT_ID);

            if (!root) {
                return;
            }

            const tag =
                String(target.tagName || "").toUpperCase();

            if (tag === "TEXTAREA") {
                return;
            }

            if (tag !== "INPUT" && tag !== "SELECT") {
                return;
            }

            event.preventDefault();

            const list =
                Array.prototype.slice.call(
                    root.querySelectorAll(FIELD_SELECTOR)
                ).filter(usable);

            const index = list.indexOf(target);

            if (index < 0) {
                return;
            }

            const step = event.shiftKey ? -1 : 1;
            const next = list[index + step];

            if (!next) {
                return;
            }

            next.focus();

            const nextType =
                String(next.type || "").toLowerCase();

            if (
                typeof next.select === "function"
                && nextType !== "checkbox"
                && nextType !== "radio"
                && nextType !== "date"
                && nextType !== "time"
                && String(next.tagName).toUpperCase() !== "SELECT"
            ) {
                try {
                    next.select();
                } catch (_) {
                    /* ignore */
                }
            }

            if (typeof next.scrollIntoView === "function") {
                try {
                    next.scrollIntoView({
                        block: "center",
                        behavior: "smooth"
                    });
                } catch (_) {
                    /* ignore */
                }
            }
        }
    );

})();
/* OEE_ENTRY_ENTER_NAV_V1_END */

/* OEE_LOSS_INPUT_NO_ARROWS_V1_START */
/*
 * The loss minute boxes are type=number, so ArrowUp / ArrowDown and
 * the mouse wheel change the value. With step=0.01 a single scroll
 * notch over a focused box silently wrote values like 0.07.
 *
 * Arrow keys are cancelled. The wheel cannot be cancelled from a
 * passive listener, so the box is blurred instead: the value only
 * changes while the box has focus, and the page keeps scrolling
 * normally.
 *
 * Typing, paste, Tab and the Enter navigation are untouched.
 */
;(function () {
    "use strict";

    var SEL = ".oee-direct-loss-input-v3";

    document.addEventListener(
        "keydown",
        function (event) {
            if (event.key !== "ArrowUp" && event.key !== "ArrowDown") {
                return;
            }
            var el = event.target;
            if (!el || typeof el.matches !== "function") { return; }
            if (!el.matches(SEL)) { return; }
            event.preventDefault();
        },
        true
    );

    document.addEventListener(
        "wheel",
        function (event) {
            var el = event.target;
            if (!el || typeof el.matches !== "function") { return; }
            if (!el.matches(SEL)) { return; }
            if (document.activeElement !== el) { return; }
            el.blur();
        },
        { passive: true, capture: true }
    );
})();
/* OEE_LOSS_INPUT_NO_ARROWS_V1_END */


/* OEE_PROCESS_CHANGE_V1_START */
/*
 * OEE_PROCESS_CHANGE_V1
 *
 * Two multi-select DROPDOWN sections for the operator to:
 *   1. Change the current process (what to run NOW)
 *   2. Change / add the next process(es) (what comes after)
 *
 * Values: supervisor_process_access minus the existing route.
 * Self-contained IIFE. Injects its own CSS.
 */
(function () {

    var HOST_ID = "machine-oee-process-change-v1";
    var CSS_ID  = "machine-oee-process-change-css-v1";

    if (!document.getElementById(CSS_ID)) {
        var style = document.createElement("style");
        style.id = CSS_ID;
        style.textContent = [
            "#" + HOST_ID + " { margin-top: 12px; }",

            "#" + HOST_ID + " .pc-header-v1 {",
            "  font-size: 13px; font-weight: 600;",
            "  color: #334155; margin-bottom: 8px; padding: 0 2px;",
            "}",

            "#" + HOST_ID + " .pc-section-v1 {",
            "  background: #f8fafc; border: 1px solid #e2e8f0;",
            "  border-radius: 8px; padding: 10px 12px;",
            "  margin-bottom: 8px; position: relative;",
            "}",

            "#" + HOST_ID + " .pc-section-title-v1 {",
            "  font-size: 12px; font-weight: 600;",
            "  color: #475569; margin-bottom: 6px;",
            "}",

            "#" + HOST_ID + " .pc-select-box-v1 {",
            "  width: 100%; min-height: 38px; padding: 4px 32px 4px 8px;",
            "  font-size: 12px; border: 1px solid #cbd5e1;",
            "  border-radius: 6px; background: #fff;",
            "  cursor: pointer; box-sizing: border-box;",
            "  display: flex; flex-wrap: wrap; gap: 4px;",
            "  align-items: center; position: relative;",
            "}",

            "#" + HOST_ID + " .pc-select-box-v1:hover {",
            "  border-color: #94a3b8;",
            "}",

            "#" + HOST_ID + " .pc-select-box-v1.open {",
            "  border-color: #3b82f6;",
            "  box-shadow: 0 0 0 2px rgba(59,130,246,0.15);",
            "}",

            "#" + HOST_ID + " .pc-select-box-v1::after {",
            "  content: '\\25BC'; position: absolute; right: 10px;",
            "  top: 50%; transform: translateY(-50%); font-size: 10px;",
            "  color: #94a3b8; pointer-events: none;",
            "}",

            "#" + HOST_ID + " .pc-placeholder-v1 {",
            "  color: #94a3b8; font-size: 12px;",
            "}",

            "#" + HOST_ID + " .pc-tag-v1 {",
            "  display: inline-flex; align-items: center; gap: 3px;",
            "  padding: 2px 8px; font-size: 11px;",
            "  background: #e0e7ff; color: #3730a3;",
            "  border-radius: 10px; white-space: nowrap;",
            "}",

            "#" + HOST_ID + " .pc-tag-x-v1 {",
            "  cursor: pointer; font-weight: 700; font-size: 13px;",
            "  line-height: 1; margin-left: 2px; color: #6366f1;",
            "}",

            "#" + HOST_ID + " .pc-tag-x-v1:hover { color: #dc2626; }",

            "#" + HOST_ID + " .pc-dropdown-v1 {",
            "  display: none; position: absolute; left: 0; right: 0;",
            "  top: 100%; margin-top: 4px; z-index: 9999;",
            "  background: #fff; border: 1px solid #cbd5e1;",
            "  border-radius: 8px; box-shadow: 0 4px 16px rgba(0,0,0,0.12);",
            "  max-height: 240px; overflow: hidden;",
            "  display: none; flex-direction: column;",
            "}",

            "#" + HOST_ID + " .pc-dropdown-v1.open {",
            "  display: flex;",
            "}",

            "#" + HOST_ID + " .pc-dd-search-v1 {",
            "  width: 100%; padding: 8px 10px; font-size: 12px;",
            "  border: none; border-bottom: 1px solid #e2e8f0;",
            "  outline: none; box-sizing: border-box;",
            "}",

            "#" + HOST_ID + " .pc-dd-list-v1 {",
            "  overflow-y: auto; flex: 1; padding: 4px 0;",
            "}",

            "#" + HOST_ID + " .pc-dd-item-v1 {",
            "  display: flex; align-items: center; gap: 8px;",
            "  padding: 7px 12px; font-size: 12px; cursor: pointer;",
            "  transition: background 0.1s;",
            "}",

            "#" + HOST_ID + " .pc-dd-item-v1:hover {",
            "  background: #f1f5f9;",
            "}",

            "#" + HOST_ID + " .pc-dd-item-v1.checked {",
            "  background: #eff6ff;",
            "}",

            "#" + HOST_ID + " .pc-dd-cb-v1 {",
            "  width: 16px; height: 16px; border: 2px solid #cbd5e1;",
            "  border-radius: 4px; flex-shrink: 0; display: flex;",
            "  align-items: center; justify-content: center;",
            "  transition: all 0.15s;",
            "}",

            "#" + HOST_ID + " .pc-dd-item-v1.checked .pc-dd-cb-v1 {",
            "  background: #3b82f6; border-color: #3b82f6;",
            "}",

            "#" + HOST_ID + " .pc-dd-item-v1.checked .pc-dd-cb-v1::after {",
            "  content: '\\2713'; color: #fff; font-size: 11px;",
            "  font-weight: 700;",
            "}",

            "#" + HOST_ID + " .pc-empty-v1 {",
            "  font-size: 12px; color: #94a3b8;",
            "  text-align: center; padding: 16px 0;",
            "}"
        ].join("\n");
        document.head.appendChild(style);
    }

    var currentSelections = [];
    var nextSelections    = [];
    var allOptions        = [];
    var singleRouteMode   = false; // AUTO_ROUTE_SINGLE_DROPDOWN_V1

    function esc(s) {
        var d = document.createElement("div");
        d.appendChild(document.createTextNode(s || ""));
        return d.innerHTML;
    }

    function buildDropdown(sectionTitle, boxId, ddId, searchId, listId, selections) {

        var h = '<div class="pc-section-v1">';
        h += '<div class="pc-section-title-v1">'
             + esc(sectionTitle) + "</div>";

        h += '<div class="pc-select-box-v1" id="' + boxId + '">';
        h += '<span class="pc-placeholder-v1">-- Select --</span>';
        h += "</div>";

        h += '<div class="pc-dropdown-v1" id="' + ddId + '">';
        h += '<input type="text" class="pc-dd-search-v1"'
             + ' id="' + searchId + '"'
             + ' placeholder="Search..." />';
        h += '<div class="pc-dd-list-v1" id="' + listId + '">';

        for (var i = 0; i < allOptions.length; i++) {
            var name = allOptions[i];
            var chk  = selections.indexOf(name) >= 0
                       ? " checked" : "";
            h += '<div class="pc-dd-item-v1' + chk + '"'
                 + ' data-name="' + esc(name) + '">'
                 + '<div class="pc-dd-cb-v1"></div>'
                 + '<span>' + esc(name) + "</span>"
                 + "</div>";
        }

        h += "</div></div></div>";
        return h;
    }

    function refreshBox(boxId, selections) {
        var box = document.getElementById(boxId);
        if (!box) { return; }

        if (!selections.length) {
            box.innerHTML =
                '<span class="pc-placeholder-v1">-- Select --</span>';
            return;
        }

        var h = "";
        for (var i = 0; i < selections.length; i++) {
            h += '<span class="pc-tag-v1">'
                 + esc(selections[i])
                 + '<span class="pc-tag-x-v1"'
                 + ' data-remove="' + esc(selections[i])
                 + '">&times;</span></span>';
        }
        box.innerHTML = h;
    }

    function refreshAutoRoutePreview() {

        var routeEl =
            document.getElementById(
                "machine-oee-auto-route-v1"
            );

        if (!routeEl) {
            return;
        }

        var route =
            currentSelections.concat(nextSelections);

        if (!route.length) {
            routeEl.innerHTML = "-";
            return;
        }

        var html = "";

        for (var i = 0; i < route.length; i++) {

            if (i > 0) {
                html += " &rarr; ";
            }

            html +=
                String(i + 1)
                + ". "
                + esc(route[i]);
        }

        routeEl.innerHTML = html;
    }


    function wireDropdown(boxId, ddId, searchId, listId, selections, refreshFn) {

        var box  = document.getElementById(boxId);
        var dd   = document.getElementById(ddId);
        var srch = document.getElementById(searchId);
        var list = document.getElementById(listId);
        if (!box || !dd) { return; }

        box.addEventListener("click", function (e) {

            var removeBtn = e.target.closest(".pc-tag-x-v1");
            if (removeBtn) {
                var rName = removeBtn.getAttribute("data-remove") || "";
                var rIdx  = selections.indexOf(rName);
                if (rIdx >= 0) { selections.splice(rIdx, 1); }

                var item = list
                    ? list.querySelector(
                          '.pc-dd-item-v1[data-name="'
                          + rName.replace(/"/g, '\\"')
                          + '"]'
                      )
                    : null;
                if (item) { item.classList.remove("checked"); }

                refreshFn();
                e.stopPropagation();
                return;
            }

            dd.classList.toggle("open");
            box.classList.toggle("open");

            if (dd.classList.contains("open") && srch) {
                setTimeout(function () { srch.focus(); }, 50);
            }
        });

        if (list) {
            list.addEventListener("click", function (e) {
                var item = e.target.closest(".pc-dd-item-v1");
                if (!item) { return; }

                var name = item.getAttribute("data-name") || "";
                var idx  = selections.indexOf(name);

                if (idx >= 0) {
                    selections.splice(idx, 1);
                    item.classList.remove("checked");
                } else {
                    selections.push(name);
                    item.classList.add("checked");
                }

                refreshFn();
            });
        }

        if (srch && list) {
            srch.addEventListener("input", function () {
                var q     = (srch.value || "").trim().toLowerCase();
                var items = list.querySelectorAll(".pc-dd-item-v1");

                for (var i = 0; i < items.length; i++) {
                    var n = (
                        items[i].getAttribute("data-name") || ""
                    ).toLowerCase();
                    items[i].style.display =
                        (!q || n.indexOf(q) >= 0) ? "" : "none";
                }
            });

            srch.addEventListener("click", function (e) {
                e.stopPropagation();
            });
        }

        document.addEventListener("click", function (e) {
            if (
                !box.contains(e.target)
                && !dd.contains(e.target)
            ) {
                dd.classList.remove("open");
                box.classList.remove("open");
            }
        });
    }

    function renderAll(host) {
        if (singleRouteMode) {
            var html = buildDropdown("Process Route","pc-cur-box-v1","pc-cur-dd-v1","pc-cur-search-v1","pc-cur-list-v1",currentSelections);
            host.innerHTML = html;
            wireDropdown("pc-cur-box-v1","pc-cur-dd-v1","pc-cur-search-v1","pc-cur-list-v1",currentSelections,function () { refreshBox("pc-cur-box-v1",currentSelections); if (typeof refreshAutoRoutePreview === "function") { refreshAutoRoutePreview(); } });
            return;
        }
        var html = '<div class="pc-header-v1">'
                 + "Process Changes (optional)</div>";

        html += buildDropdown(
            "Change Current Process",
            "pc-cur-box-v1", "pc-cur-dd-v1",
            "pc-cur-search-v1", "pc-cur-list-v1",
            currentSelections
        );

        html += buildDropdown(
            "Change / Add Next Process",
            "pc-nxt-box-v1", "pc-nxt-dd-v1",
            "pc-nxt-search-v1", "pc-nxt-list-v1",
            nextSelections
        );

        host.innerHTML = html;

        wireDropdown(
            "pc-cur-box-v1", "pc-cur-dd-v1",
            "pc-cur-search-v1", "pc-cur-list-v1",
            currentSelections,
            function () {
                refreshBox("pc-cur-box-v1", currentSelections);
                refreshAutoRoutePreview();
            }
        );

        wireDropdown(
            "pc-nxt-box-v1", "pc-nxt-dd-v1",
            "pc-nxt-search-v1", "pc-nxt-list-v1",
            nextSelections,
            function () {
                refreshBox("pc-nxt-box-v1", nextSelections);
                refreshAutoRoutePreview();
            }
        );
    }

    window.machineOeeLoadProcessChangeV1 = function (jobCardNo, mode) {

        singleRouteMode = true; // PROCESS_ROUTE_SINGLE_DROPDOWN_ALL_V1

        currentSelections = [];
        nextSelections    = [];
        allOptions        = [];

        var host = document.getElementById(HOST_ID);
        if (!host) { return; }

        if (!jobCardNo) {
            host.innerHTML = "";
            return;
        }

        host.innerHTML =
            '<div class="pc-empty-v1">Loading\u2026</div>';

        fetch(
            "/api/oee-machine/process-change-options"
            + "?job_card_no="
            + encodeURIComponent(jobCardNo)
        )
            .then(function (r) { return r.json(); })
            .then(function (d) {
                if (
                    !d.success
                    || !d.options
                    || !d.options.length
                ) {
                    host.innerHTML =
                        '<div class="pc-empty-v1">'
                        + "No additional processes available"
                        + "</div>";
                    return;
                }

                allOptions = d.options;
                renderAll(host);
            })
            .catch(function () {
                host.innerHTML = "";
            });
    };

    window.machineOeeProcessChangeSelectionsV1 = function () { if (singleRouteMode) { return { change_current: currentSelections.length ? [currentSelections[0]] : [], change_next: currentSelections.slice(1), selected_route: currentSelections.slice() }; } return { change_current: currentSelections.slice(), change_next: nextSelections.slice() }; };

})();
/* OEE_PROCESS_CHANGE_V1_END */


/* OEE_PROCESS_ROUTE_DRAWER_V1_START */
/*
 * ERPNext-style Process Route interaction.
 *
 * Main JC card:
 *   Current Process [ -> ]
 *
 * Clicking it opens a right-side drawer.
 *
 * IMPORTANT:
 * - Existing process-change selector remains the source of truth.
 * - Existing machineOeeProcessChangeSelectionsV1() is untouched.
 * - Existing Start payload is untouched.
 * - Existing Auto-JC / Process Master Draft logic is untouched.
 */
(function () {
    "use strict";

    var HOST_ID =
        "machine-oee-process-change-v1";

    var DRAWER_ID =
        "machine-oee-process-route-drawer-v1";

    var CSS_ID =
        "machine-oee-process-route-drawer-css-v1";

    var baseLoadProcessChange =
        window.machineOeeLoadProcessChangeV1;


    if (
        typeof baseLoadProcessChange
        !== "function"
    ) {
        return;
    }


    /* ---------------------------------------------------------
     * CSS
     * --------------------------------------------------------- */

    function ensureCss() {

        if (document.getElementById(CSS_ID)) {
            return;
        }

        var style =
            document.createElement("style");

        style.id = CSS_ID;

        style.textContent = [

            ".oee-process-link-tile-v1 {",
            "  position: relative;",
            "  cursor: pointer;",
            "  padding-right: 46px !important;",
            "  transition: border-color .15s ease, box-shadow .15s ease, background .15s ease;",
            "}",

            ".oee-process-link-tile-v1:hover {",
            "  border-color: #94a3b8 !important;",
            "  background: #f8fafc;",
            "}",

            ".oee-process-link-arrow-v1 {",
            "  position: absolute;",
            "  top: 50%;",
            "  right: 12px;",
            "  transform: translateY(-50%);",
            "  width: 28px;",
            "  height: 28px;",
            "  border: 0;",
            "  border-radius: 7px;",
            "  background: transparent;",
            "  color: #64748b;",
            "  display: flex;",
            "  align-items: center;",
            "  justify-content: center;",
            "  cursor: pointer;",
            "  font-size: 14px;",
            "}",

            ".oee-process-link-arrow-v1:hover {",
            "  background: #e2e8f0;",
            "  color: #173d68;",
            "}",

            ".oee-route-selected-preview-v1 {",
            "  display: block;",
            "  margin-top: 5px;",
            "  font-size: 10px;",
            "  line-height: 1.35;",
            "  font-weight: 700;",
            "  color: #2563eb;",
            "}",


            "#" + DRAWER_ID + " {",
            "  position: fixed;",
            "  inset: 0;",
            "  z-index: 100000;",
            "  display: none;",
            "}",

            "#" + DRAWER_ID + ".open {",
            "  display: block;",
            "}",

            "#" + DRAWER_ID + " .oee-route-drawer-backdrop-v1 {",
            "  position: absolute;",
            "  inset: 0;",
            "  background: rgba(15,23,42,.42);",
            "}",

            "#" + DRAWER_ID + " .oee-route-drawer-panel-v1 {",
            "  position: absolute;",
            "  top: 0;",
            "  right: 0;",
            "  width: min(560px, 96vw);",
            "  height: 100%;",
            "  background: #ffffff;",
            "  box-shadow: -8px 0 30px rgba(15,23,42,.20);",
            "  display: flex;",
            "  flex-direction: column;",
            "  animation: oeeRouteDrawerInV1 .18s ease-out;",
            "}",

            "@keyframes oeeRouteDrawerInV1 {",
            "  from { transform: translateX(30px); opacity: .7; }",
            "  to   { transform: translateX(0); opacity: 1; }",
            "}",

            "#" + DRAWER_ID + " .oee-route-drawer-head-v1 {",
            "  min-height: 68px;",
            "  padding: 14px 18px;",
            "  border-bottom: 1px solid #e2e8f0;",
            "  display: flex;",
            "  align-items: center;",
            "  justify-content: space-between;",
            "  gap: 12px;",
            "}",

            "#" + DRAWER_ID + " .oee-route-drawer-title-v1 {",
            "  display: flex;",
            "  flex-direction: column;",
            "  gap: 3px;",
            "}",

            "#" + DRAWER_ID + " .oee-route-drawer-title-v1 strong {",
            "  font-size: 16px;",
            "  color: #172235;",
            "}",

            "#" + DRAWER_ID + " .oee-route-drawer-title-v1 span {",
            "  font-size: 11px;",
            "  color: #64748b;",
            "}",

            "#" + DRAWER_ID + " .oee-route-drawer-close-v1 {",
            "  width: 34px;",
            "  height: 34px;",
            "  border: 1px solid #e2e8f0;",
            "  border-radius: 8px;",
            "  background: #fff;",
            "  color: #475569;",
            "  cursor: pointer;",
            "  font-size: 16px;",
            "}",

            "#" + DRAWER_ID + " .oee-route-current-v1 {",
            "  margin: 16px 18px 0;",
            "  padding: 12px 14px;",
            "  border: 1px solid #dbeafe;",
            "  border-radius: 9px;",
            "  background: #f8fbff;",
            "}",

            "#" + DRAWER_ID + " .oee-route-current-v1 span {",
            "  display: block;",
            "  font-size: 10px;",
            "  text-transform: uppercase;",
            "  letter-spacing: .04em;",
            "  font-weight: 800;",
            "  color: #64748b;",
            "  margin-bottom: 4px;",
            "}",

            "#" + DRAWER_ID + " .oee-route-current-v1 strong {",
            "  display: block;",
            "  font-size: 13px;",
            "  color: #172235;",
            "}",

            "#" + DRAWER_ID + " .oee-route-drawer-body-v1 {",
            "  flex: 1;",
            "  overflow-y: auto;",
            "  padding: 16px 18px;",
            "}",

            "#" + DRAWER_ID + " .oee-route-drawer-section-title-v1 {",
            "  font-size: 11px;",
            "  font-weight: 900;",
            "  text-transform: uppercase;",
            "  letter-spacing: .04em;",
            "  color: #475569;",
            "  margin-bottom: 8px;",
            "}",

            "#" + DRAWER_ID + " .oee-route-drawer-help-v1 {",
            "  font-size: 11px;",
            "  line-height: 1.5;",
            "  color: #64748b;",
            "  margin-bottom: 12px;",
            "}",

            "#" + DRAWER_ID + " .oee-route-selector-host-v1 {",
            "  width: 100%;",
            "}",

            "#" + DRAWER_ID + " #" + HOST_ID + " {",
            "  margin-top: 0 !important;",
            "}",

            "#" + DRAWER_ID + " .pc-section-v1 {",
            "  margin-bottom: 10px;",
            "}",

            "#" + DRAWER_ID + " .pc-dropdown-v1 {",
            "  z-index: 100005 !important;",
            "}",

            "#" + DRAWER_ID + " .oee-route-drawer-foot-v1 {",
            "  padding: 12px 18px;",
            "  border-top: 1px solid #e2e8f0;",
            "  background: #f8fafc;",
            "  display: flex;",
            "  align-items: center;",
            "  justify-content: space-between;",
            "  gap: 12px;",
            "}",

            "#" + DRAWER_ID + " .oee-route-drawer-note-v1 {",
            "  font-size: 10px;",
            "  color: #64748b;",
            "  line-height: 1.35;",
            "}",

            "#" + DRAWER_ID + " .oee-route-apply-v1 {",
            "  border: 0;",
            "  border-radius: 7px;",
            "  background: #173d68;",
            "  color: #fff;",
            "  padding: 9px 18px;",
            "  font-size: 12px;",
            "  font-weight: 800;",
            "  cursor: pointer;",
            "  white-space: nowrap;",
            "}",

            "#" + DRAWER_ID + " .oee-route-apply-v1:hover {",
            "  background: #102f53;",
            "}"

        ].join("\n");

        document.head.appendChild(style);
    }


    /* ---------------------------------------------------------
     * DRAWER
     * --------------------------------------------------------- */

    function ensureDrawer() {

        ensureCss();

        var drawer =
            document.getElementById(DRAWER_ID);

        if (drawer) {
            return drawer;
        }

        drawer =
            document.createElement("div");

        drawer.id = DRAWER_ID;

        drawer.innerHTML =
            '<div class="oee-route-drawer-backdrop-v1"></div>'
            + '<aside class="oee-route-drawer-panel-v1">'
            +   '<div class="oee-route-drawer-head-v1">'
            +       '<div class="oee-route-drawer-title-v1">'
            +           '<strong>Process Route</strong>'
            +           '<span>Review or change the production process route</span>'
            +       '</div>'
            +       '<button type="button"'
            +           ' class="oee-route-drawer-close-v1"'
            +           ' title="Close">'
            +           '<i class="fa fa-times" aria-hidden="true"></i>'
            +       '</button>'
            +   '</div>'

            +   '<div class="oee-route-current-v1">'
            +       '<span>Current Process</span>'
            +       '<strong id="oee-route-current-value-v1">-</strong>'
            +   '</div>'

            +   '<div class="oee-route-drawer-body-v1">'
            +       '<div class="oee-route-drawer-section-title-v1">'
            +           'Select Processes'
            +       '</div>'
            +       '<div class="oee-route-drawer-help-v1">'
            +           'The first selected process becomes the current process. '
            +           'Processes selected after it become the next production route.'
            +       '</div>'
            +       '<div class="oee-route-selector-host-v1"'
            +            ' id="oee-route-selector-host-v1"></div>'
            +   '</div>'

            +   '<div class="oee-route-drawer-foot-v1">'
            +       '<div class="oee-route-drawer-note-v1">'
            +           'The route is saved only when the Job Card is started.'
            +       '</div>'
            +       '<button type="button" class="oee-route-apply-v1">'
            +           'Apply Route'
            +       '</button>'
            +   '</div>'
            + '</aside>';

        document.body.appendChild(drawer);


        drawer
            .querySelector(
                ".oee-route-drawer-backdrop-v1"
            )
            .addEventListener(
                "click",
                closeDrawer
            );


        drawer
            .querySelector(
                ".oee-route-drawer-close-v1"
            )
            .addEventListener(
                "click",
                closeDrawer
            );


        drawer
            .querySelector(
                ".oee-route-apply-v1"
            )
            .addEventListener(
                "click",
                function () {

                    updateSelectedPreview();
                    closeDrawer();
                }
            );


        return drawer;
    }


    function closeDrawer() {

        var drawer =
            document.getElementById(DRAWER_ID);

        if (drawer) {
            drawer.classList.remove("open");
        }

        document.body.style.overflow = "";
    }


    function currentProcessText() {

        var stageSelect =
            document.getElementById(
                "machine-oee-stage-select-v1"
            );

        if (
            stageSelect
            && stageSelect.selectedIndex >= 0
        ) {

            var stageText =
                String(
                    stageSelect.options[
                        stageSelect.selectedIndex
                    ]?.textContent
                    || ""
                )
                .replace(/\s+/g, " ")
                .trim();

            if (stageText) {
                return stageText;
            }
        }


        var autoProcess =
            document.getElementById(
                "machine-oee-auto-process-v1"
            );

        if (
            autoProcess
            && String(autoProcess.value || "").trim()
        ) {
            return String(
                autoProcess.value || ""
            ).trim();
        }


        try {

            if (
                typeof machineOeeCurrentFetchedJcV1
                !== "undefined"
                &&
                machineOeeCurrentFetchedJcV1
            ) {

                var cardProcess =
                    String(
                        machineOeeCurrentFetchedJcV1
                            .current_process
                        ||
                        machineOeeCurrentFetchedJcV1
                            .wip_status
                        ||
                        ""
                    ).trim();

                if (cardProcess) {
                    return cardProcess;
                }
            }

        } catch (_) {
        }


        var tile =
            findProcessTile();

        if (tile) {

            var strong =
                tile.querySelector("strong");

            if (strong) {

                var value =
                    String(
                        strong.textContent || ""
                    )
                    .replace(/\s+/g, " ")
                    .trim();

                if (value) {
                    return value;
                }
            }
        }


        return "Select Process";
    }


    function openDrawer() {

        var drawer =
            ensureDrawer();

        var currentValue =
            drawer.querySelector(
                "#oee-route-current-value-v1"
            );

        if (currentValue) {
            currentValue.textContent =
                currentProcessText();
        }


        drawer.classList.add("open");

        document.body.style.overflow =
            "hidden";
    }


    /* ---------------------------------------------------------
     * CURRENT PROCESS TILE
     * --------------------------------------------------------- */

    function findProcessTile() {

        var result =
            document.getElementById(
                "machine-oee-jc-result-v1"
            );

        if (!result) {
            return null;
        }


        var autoChip =
            result.querySelector(
                ".jc-status-chip-v1"
            );


        var isAuto =
            String(
                autoChip?.textContent || ""
            )
            .toUpperCase()
            .indexOf("AUTO-JC") >= 0;


        var tiles =
            result.querySelectorAll(
                ".jc-info-v1"
            );


        for (
            var i = 0;
            i < tiles.length;
            i++
        ) {

            var label =
                String(
                    tiles[i]
                        .querySelector("span")
                        ?.textContent
                    || ""
                )
                .replace(/\s+/g, " ")
                .trim()
                .toLowerCase();


            if (
                label === "current process"
                ||
                label === "select process / qty"
                ||
                (
                    isAuto
                    &&
                    label === "process route"
                )
            ) {
                return tiles[i];
            }
        }


        return null;
    }


    function decorateCurrentProcessTile() {

        var tile =
            findProcessTile();

        if (!tile) {
            return;
        }


        if (
            tile.dataset
                .oeeProcessRouteDrawerV1
            === "1"
        ) {
            return;
        }


        tile.dataset
            .oeeProcessRouteDrawerV1 =
            "1";


        tile.classList.add(
            "oee-process-link-tile-v1"
        );


        var arrow =
            document.createElement(
                "button"
            );

        arrow.type = "button";

        arrow.className =
            "oee-process-link-arrow-v1";

        arrow.title =
            "Open Process Route";

        arrow.setAttribute(
            "aria-label",
            "Open Process Route"
        );

        arrow.innerHTML =
            '<i class="fa fa-arrow-right" aria-hidden="true"></i>';


        arrow.addEventListener(
            "click",
            function (event) {

                event.preventDefault();
                event.stopPropagation();

                openDrawer();
            }
        );


        tile.appendChild(arrow);


        tile.addEventListener(
            "click",
            function (event) {

                if (
                    event.target.closest(
                        "input,select,a,button"
                    )
                ) {
                    return;
                }

                openDrawer();
            }
        );
    }


    function updateSelectedPreview() {

        var tile =
            findProcessTile();

        if (!tile) {
            return;
        }


        var existing =
            tile.querySelector(
                ".oee-route-selected-preview-v1"
            );

        if (existing) {
            existing.remove();
        }


        if (
            typeof window
                .machineOeeProcessChangeSelectionsV1
            !== "function"
        ) {
            return;
        }


        var selected =
            window
                .machineOeeProcessChangeSelectionsV1()
            || {};


        var route =
            Array.isArray(
                selected.selected_route
            )
            ?
            selected.selected_route
            :
            [];


        if (!route.length) {
            return;
        }


        var preview =
            document.createElement("span");

        preview.className =
            "oee-route-selected-preview-v1";

        preview.textContent =
            "Selected: "
            + route.join(" -> ");


        tile.appendChild(preview);
    }


    /* ---------------------------------------------------------
     * MOVE EXISTING WORKING SELECTOR INTO DRAWER
     * --------------------------------------------------------- */

    window.machineOeeLoadProcessChangeV1 =
        function (
            jobCardNo,
            mode
        ) {

            var drawer =
                ensureDrawer();


            var selectorHost =
                drawer.querySelector(
                    "#oee-route-selector-host-v1"
                );


            if (selectorHost) {

                var oldHost =
                    selectorHost.querySelector(
                        "#" + HOST_ID
                    );

                if (oldHost) {
                    oldHost.remove();
                }
            }


            /*
             * Call the already-working process-change loader.
             * It still owns:
             *   currentSelections
             *   allOptions
             *   dropdown events
             *   selection getter
             */
            baseLoadProcessChange(
                jobCardNo,
                mode
            );


            var sourceHost =
                document.querySelector(
                    "#machine-oee-jc-result-v1"
                    + " #"
                    + HOST_ID
                );


            if (
                !sourceHost
                ||
                !selectorHost
            ) {

                decorateCurrentProcessTile();
                return;
            }


            /*
             * Moving the original node preserves every existing
             * event listener and the original selector state.
             */
            selectorHost.innerHTML = "";

            selectorHost.appendChild(
                sourceHost
            );

            sourceHost.style.display =
                "block";

            sourceHost.style.marginTop =
                "0";


            decorateCurrentProcessTile();
        };


    /* ---------------------------------------------------------
     * DYNAMIC JC CARD OBSERVER
     * --------------------------------------------------------- */

    var resultHost =
        document.getElementById(
            "machine-oee-jc-result-v1"
        );


    if (resultHost) {

        var observer =
            new MutationObserver(
                function () {

                    window.setTimeout(
                        decorateCurrentProcessTile,
                        0
                    );
                }
            );


        observer.observe(
            resultHost,
            {
                childList: true,
                subtree: true
            }
        );
    }


    document.addEventListener(
        "keydown",
        function (event) {

            if (
                event.key === "Escape"
            ) {
                closeDrawer();
            }
        }
    );


    window.setTimeout(
        decorateCurrentProcessTile,
        100
    );

})();
/* OEE_PROCESS_ROUTE_DRAWER_V1_END */


/* OEE_PROCESS_MASTER_REDIRECT_V1_START */
/*
 * Current Process -> Process Master Edit Process Route
 *
 * Replaces the Process Route drawer interaction.
 * Existing drawer code is left in place but hidden/bypassed
 * so this patch is safe and reversible.
 */
(function () {
    "use strict";

    var CSS_ID =
        "oee-process-master-redirect-css-v1";


    function ensureCss() {

        if (document.getElementById(CSS_ID)) {
            return;
        }

        var style =
            document.createElement("style");

        style.id = CSS_ID;

        style.textContent = [
            ".oee-process-link-tile-v1 {",
            "  cursor: pointer !important;",
            "}",

            ".oee-process-link-tile-v1:hover {",
            "  border-color: #94a3b8 !important;",
            "  background: #f8fafc !important;",
            "}"
        ].join("\n");

        document.head.appendChild(style);
    }


    function getFetchedData() {

        try {

            return (
                window.machineOeeUiFetchedDetailsV57
                || {}
            );

        } catch (_) {

            return {};
        }
    }


    function getItemCode() {

        var data =
            getFetchedData();

        var itemCode =
            String(
                data
                && data.job_card
                && data.job_card.child_code
                || ""
            ).trim();


        if (itemCode) {
            return itemCode;
        }


        /*
         * OEE_AUTO_JC_PROCESS_MASTER_REDIRECT_V1
         *
         * Auto-JC does not exist in JMS yet, therefore there is
         * no fetched job_card.child_code.
         *
         * Use the item code already entered by the operator.
         */
        if (
            typeof machineOeeItemEntryStateV1
            !== "undefined"
            &&
            machineOeeItemEntryStateV1
        ) {

            itemCode =
                String(
                    machineOeeItemEntryStateV1.itemCode
                    || ""
                ).trim();


            if (itemCode) {
                return itemCode;
            }
        }


        return "";
    }


    function getJobCardNo() {

        var data =
            getFetchedData();

        var jc =
            String(
                data
                && data.job_card
                && data.job_card.job_card_no
                || ""
            ).trim();


        if (jc) {
            return jc;
        }


        /*
         * AUTO-JC:
         * Use the editable JC number shown inside the Auto-JC card.
         *
         * Do NOT use the main OEE input here because during
         * Item Code mode it contains NACPL0000033, not the JC No.
         */
        var autoJcInput =
            document.getElementById(
                "machine-oee-auto-jc-v1"
            );


        jc =
            String(
                autoJcInput
                && autoJcInput.value
                || ""
            ).trim();


        if (jc) {
            return jc;
        }


        if (
            typeof machineOeeItemEntryStateV1
            !== "undefined"
            &&
            machineOeeItemEntryStateV1
        ) {

            jc =
                String(
                    machineOeeItemEntryStateV1.enteredJc
                    || ""
                ).trim();


            if (jc) {
                return jc;
            }
        }


        var input =
            document.getElementById(
                "machine-oee-jc-input"
            );


        return String(
            input
            && input.value
            || ""
        ).trim();
    }


    function getReturnUrl() {

        return (
            window.location.pathname
            + window.location.search
            + window.location.hash
        );
    }


    function goToProcessMaster() {

        var itemCode =
            getItemCode();

        var jobCardNo =
            getJobCardNo();


        if (!itemCode) {

            if (
                window.ERP
                && typeof ERP.toast === "function"
            ) {

                ERP.toast(
                    "Item Code is not available for this Job Card.",
                    "warn"
                );

            } else {

                alert(
                    "Item Code is not available for this Job Card."
                );
            }

            return;
        }


        /*
         * OEE_PM_REDIRECT_OFF_V1
         *
         * The operator screen no longer sends anyone to Process
         * Master mid-entry. Route changes are made in the
         * Process / Setup dropdown instead.
         */
        return;

        var params =
            new URLSearchParams();

        params.set(
            "oee_process_edit",
            itemCode
        );

        if (jobCardNo) {

            params.set(
                "jc",
                jobCardNo
            );
        }

        params.set(
            "return_to",
            getReturnUrl()
        );


        window.location.href =
            "/page2?"
            + params.toString();
    }


    function isCurrentProcessTile(element) {

        if (!element) {
            return false;
        }

        var tile =
            element.closest(
                ".jc-info-v1"
            );

        if (!tile) {
            return false;
        }


        var label =
            String(
                tile.querySelector("span")
                && tile.querySelector("span").textContent
                || ""
            )
            .replace(/\s+/g, " ")
            .trim()
            .toLowerCase();


        return (
            label === "current process"
            || label === "select process / qty"
            || label === "process route"
        );
    }


    /*
     * Capture phase is intentional.
     *
     * The previous drawer patch attached normal click handlers
     * directly to the tile/button. Capture interception prevents
     * those older handlers from opening the drawer.
     */
    document.addEventListener(
        "click",
        function (event) {

            if (
                !isCurrentProcessTile(
                    event.target
                )
            ) {
                return;
            }


            /*
             * OEE_AUTO_JC_PROCESS_ROUTE_FIX_V2
             *
             * Auto-JC does not exist in JMS yet.
             * Its Process Route tile must use the existing
             * OEE Process Route selector instead of Process Master.
             */
            var resultHost =
                document.getElementById(
                    "machine-oee-jc-result-v1"
                );

            var isAutoJcRoute =
                !!(
                    resultHost
                    &&
                    resultHost.querySelector(
                        "#machine-oee-auto-jc-v1"
                    )
                );

            if (isAutoJcRoute) {

                /*
                 * OEE_AUTO_JC_FORCE_PM_REDIRECT_V3
                 *
                 * Auto-JC Process Route uses the same
                 * Process Master Edit Process Route page
                 * as the normal JC flow.
                 */
                event.preventDefault();
                event.stopPropagation();
                event.stopImmediatePropagation();

                goToProcessMaster();

                return;
            }


            event.preventDefault();
            event.stopPropagation();
            event.stopImmediatePropagation();

            goToProcessMaster();

        },
        true
    );


    function decorate() {

        ensureCss();

        var result =
            document.getElementById(
                "machine-oee-jc-result-v1"
            );

        if (!result) {
            return;
        }


        var tiles =
            result.querySelectorAll(
                ".jc-info-v1"
            );


        for (
            var i = 0;
            i < tiles.length;
            i++
        ) {

            var labelEl =
                tiles[i].querySelector(
                    "span"
                );

            var label =
                String(
                    labelEl
                    && labelEl.textContent
                    || ""
                )
                .replace(/\s+/g, " ")
                .trim()
                .toLowerCase();


            if (
                label !== "current process"
                &&
                label !== "select process / qty"
                &&
                label !== "process route"
            ) {
                continue;
            }


            tiles[i].classList.add(
                "oee-process-link-tile-v1"
            );

            tiles[i].title =
                "Edit Process Route in Process Master";


            var arrow =
                tiles[i].querySelector(
                    ".oee-process-link-arrow-v1"
                );

            if (arrow) {

                arrow.title =
                    "Edit Process Route in Process Master";

                arrow.setAttribute(
                    "aria-label",
                    "Edit Process Route in Process Master"
                );
            }
        }
    }


    var host =
        document.getElementById(
            "machine-oee-jc-result-v1"
        );


    if (host) {

        var observer =
            new MutationObserver(
                function () {
                    decorate();
                }
            );

        observer.observe(
            host,
            {
                childList: true,
                subtree: true
            }
        );
    }


    ensureCss();

    window.setTimeout(
        decorate,
        100
    );

})();
/* OEE_PROCESS_MASTER_REDIRECT_V1_END */

/* OEE_RESTORE_JC_V4_START */
(function () {
    "use strict";

    function restoreOeeJobCard() {
        var jc = "";

        try {
            jc = String(
                sessionStorage.getItem("NMTG_OEE_RETURN_JC_V4") || ""
            ).trim();
        } catch (e) {
            return;
        }

        if (!jc) {
            return;
        }

        var input = document.getElementById("machine-oee-jc-input");
        var fetchBtn = document.getElementById("machine-oee-fetch-btn");

        if (!input || !fetchBtn) {
            window.setTimeout(restoreOeeJobCard, 150);
            return;
        }

        try {
            sessionStorage.removeItem("NMTG_OEE_RETURN_JC_V4");
        } catch (e) {}

        input.value = jc;

        window.setTimeout(function () {
            fetchBtn.click();
        }, 100);
    }

    if (document.readyState === "loading") {
        document.addEventListener(
            "DOMContentLoaded",
            restoreOeeJobCard,
            { once: true }
        );
    } else {
        restoreOeeJobCard();
    }
})();
/* OEE_RESTORE_JC_V4_END */


/* OEE_JC_PREVIOUS_ENTRIES_UI_V1_START */
/*
 * Compact read-only history for previously completed
 * OEE entries of the fetched Job Card.
 *
 * Existing fetch/start/production/OEE logic is untouched.
 */
(function () {
    "use strict";

    var HOST_ID =
        "machine-oee-jc-result-v1";

    var PANEL_ID =
        "machine-oee-jc-history-v1";

    var STYLE_ID =
        "machine-oee-jc-history-style-v1";

    var DEFAULT_VISIBLE =
        3;


    function escapeHtml(value) {

        return String(
            value == null
                ? ""
                : value
        )
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
    }


    function ensureStyle() {

        if (document.getElementById(STYLE_ID)) {
            return;
        }

        var style =
            document.createElement("style");

        style.id =
            STYLE_ID;

        style.textContent = [

            "#" + PANEL_ID + " {",
            "  margin-top: 12px;",
            "  border: 1px solid #dfe5ec;",
            "  border-radius: 10px;",
            "  background: #ffffff;",
            "  overflow: hidden;",
            "  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);",
            "}",

            "#" + PANEL_ID + " .oee-history-head-v1 {",
            "  display: flex;",
            "  align-items: center;",
            "  justify-content: space-between;",
            "  gap: 12px;",
            "  padding: 10px 14px;",
            "  border-bottom: 1px solid #edf1f5;",
            "  background: #f8fafc;",
            "}",

            "#" + PANEL_ID + " .oee-history-title-v1 {",
            "  display: flex;",
            "  align-items: center;",
            "  gap: 8px;",
            "  min-width: 0;",
            "  color: #1e293b;",
            "  font-size: 13px;",
            "  font-weight: 700;",
            "}",

            "#" + PANEL_ID + " .oee-history-title-v1 i {",
            "  color: #64748b;",
            "  font-size: 13px;",
            "}",

            "#" + PANEL_ID + " .oee-history-count-v1 {",
            "  flex: 0 0 auto;",
            "  padding: 3px 8px;",
            "  border-radius: 999px;",
            "  background: #e9eef5;",
            "  color: #475569;",
            "  font-size: 11px;",
            "  font-weight: 700;",
            "}",

            "#" + PANEL_ID + " .oee-history-table-wrap-v1 {",
            "  width: 100%;",
            "  overflow-x: auto;",
            "}",

            "#" + PANEL_ID + " table {",
            "  width: 100%;",
            "  min-width: 760px;",
            "  border-collapse: collapse;",
            "  table-layout: fixed;",
            "}",

            "#" + PANEL_ID + " th {",
            "  padding: 8px 12px;",
            "  text-align: left;",
            "  background: #ffffff;",
            "  border-bottom: 1px solid #edf1f5;",
            "  color: #64748b;",
            "  font-size: 10px;",
            "  font-weight: 700;",
            "  text-transform: uppercase;",
            "  letter-spacing: .04em;",
            "}",

            "#" + PANEL_ID + " td {",
            "  padding: 9px 12px;",
            "  border-bottom: 1px solid #f1f5f9;",
            "  color: #334155;",
            "  font-size: 12px;",
            "  vertical-align: middle;",
            "}",

            "#" + PANEL_ID + " tbody tr:last-child td {",
            "  border-bottom: 0;",
            "}",

            "#" + PANEL_ID + " tbody tr:hover td {",
            "  background: #fafcff;",
            "}",

            "#" + PANEL_ID + " .oee-history-jc-v1 {",
            "  font-weight: 700;",
            "  color: #173d68;",
            "  white-space: nowrap;",
            "}",

            "#" + PANEL_ID + " .oee-history-model-v1 {",
            "  overflow: hidden;",
            "  text-overflow: ellipsis;",
            "  white-space: nowrap;",
            "}",

            "#" + PANEL_ID + " .oee-history-number-v1 {",
            "  font-weight: 700;",
            "  white-space: nowrap;",
            "}",

            "#" + PANEL_ID + " th:nth-child(1),",
            "#" + PANEL_ID + " td:nth-child(1) {",
            "  width: 125px;",
            "}",

            "#" + PANEL_ID + " th:nth-child(2),",
            "#" + PANEL_ID + " td:nth-child(2) {",
            "  width: auto;",
            "}",

            "#" + PANEL_ID + " th:nth-child(3),",
            "#" + PANEL_ID + " td:nth-child(3) {",
            "  width: 70px;",
            "  text-align: center;",
            "}",

            "#" + PANEL_ID + " th:nth-child(4),",
            "#" + PANEL_ID + " td:nth-child(4) {",
            "  width: 90px;",
            "  text-align: center;",
            "}",

            "#" + PANEL_ID + " th:nth-child(5),",
            "#" + PANEL_ID + " td:nth-child(5) {",
            "  width: 120px;",
            "  text-align: center;",
            "}",

            "#" + PANEL_ID + " .oee-history-foot-v1 {",
            "  display: flex;",
            "  justify-content: flex-end;",
            "  padding: 7px 12px;",
            "  border-top: 1px solid #edf1f5;",
            "  background: #fbfcfe;",
            "}",

            "#" + PANEL_ID + " .oee-history-toggle-v1 {",
            "  border: 0;",
            "  background: transparent;",
            "  color: #315f91;",
            "  font-size: 11px;",
            "  font-weight: 700;",
            "  cursor: pointer;",
            "  padding: 3px 5px;",
            "}",

            "#" + PANEL_ID + " .oee-history-toggle-v1:hover {",
            "  text-decoration: underline;",
            "}",

            "#" + PANEL_ID + " .oee-history-extra-v1 {",
            "  display: none;",
            "}",

            "#" + PANEL_ID + ".expanded .oee-history-extra-v1 {",
            "  display: table-row;",
            "}",

            "@media (max-width: 760px) {",

            "  #" + PANEL_ID + " {",
            "    border-radius: 8px;",
            "  }",

            "  #" + PANEL_ID + " .oee-history-head-v1 {",
            "    padding: 9px 11px;",
            "  }",

            "  #" + PANEL_ID + " th,",
            "  #" + PANEL_ID + " td {",
            "    padding: 8px 10px;",
            "  }",

            "}"

        ].join("\n");

        document.head.appendChild(
            style
        );
    }


    function removePanel() {

        var panel =
            document.getElementById(
                PANEL_ID
            );

        if (panel) {
            panel.remove();
        }
    }


    function buildRows(entries) {

        return entries.map(
            function (entry, index) {

                var extraClass =
                    index >= DEFAULT_VISIBLE
                        ? " oee-history-extra-v1"
                        : "";

                return (
                    '<tr class="' + extraClass.trim() + '">'
                    + '<td class="oee-history-jc-v1">'
                    + escapeHtml(entry.job_card_no || "-")
                    + '</td>'

                    + '<td class="oee-history-model-v1"'
                    + ' title="'
                    + escapeHtml(entry.model_name || "-")
                    + '">'
                    + escapeHtml(entry.model_name || "-")
                    + '</td>'

                    + '<td class="oee-history-number-v1">'
                    + escapeHtml(entry.qty ?? 0)
                    + '</td>'

                    + '<td class="oee-history-number-v1">'
                    + escapeHtml(entry.cycle_time || "00:00")
                    + '</td>'

                    + '<td class="oee-history-number-v1">'
                    + escapeHtml(
                        entry.load_unload_time
                        || "00:00"
                    )
                    + '</td>'

                    + '</tr>'
                );
            }
        ).join("");
    }


    function renderPanel(entries) {

        removePanel();

        if (
            !Array.isArray(entries)
            ||
            !entries.length
        ) {
            return;
        }

        ensureStyle();

        var host =
            document.getElementById(
                HOST_ID
            );

        if (!host) {
            return;
        }

        var panel =
            document.createElement("div");

        panel.id =
            PANEL_ID;

        var countText =
            entries.length === 1
                ? "1 entry"
                : entries.length + " entries";

        var toggleHtml =
            entries.length > DEFAULT_VISIBLE
                ? (
                    '<div class="oee-history-foot-v1">'
                    + '<button type="button"'
                    + ' class="oee-history-toggle-v1">'
                    + 'View all '
                    + escapeHtml(entries.length)
                    + '</button>'
                    + '</div>'
                )
                : "";

        panel.innerHTML =
            '<div class="oee-history-head-v1">'

            + '<div class="oee-history-title-v1">'
            + '<i class="fa fa-history" aria-hidden="true"></i>'
            + '<span>Previous OEE Entries</span>'
            + '</div>'

            + '<span class="oee-history-count-v1">'
            + escapeHtml(countText)
            + '</span>'

            + '</div>'

            + '<div class="oee-history-table-wrap-v1">'

            + '<table>'

            + '<thead>'
            + '<tr>'
            + '<th>JC No.</th>'
            + '<th>Model Name</th>'
            + '<th>Qty</th>'
            + '<th>Cycle</th>'
            + '<th>Load / Unload</th>'
            + '</tr>'
            + '</thead>'

            + '<tbody>'
            + buildRows(entries)
            + '</tbody>'

            + '</table>'

            + '</div>'

            + toggleHtml;

        host.appendChild(
            panel
        );


        var toggle =
            panel.querySelector(
                ".oee-history-toggle-v1"
            );

        if (toggle) {

            toggle.addEventListener(
                "click",
                function () {

                    var expanded =
                        panel.classList.toggle(
                            "expanded"
                        );

                    toggle.textContent =
                        expanded
                            ? "Show latest 3"
                            : (
                                "View all "
                                + entries.length
                            );
                }
            );
        }
    }


    async function loadHistory(jobCardNo) {

        removePanel();

        jobCardNo =
            String(
                jobCardNo
                || ""
            ).trim();

        if (!jobCardNo) {
            return;
        }

        try {

            var response =
                await fetch(
                    "/api/oee-machine/jc-previous-entries"
                    + "?job_card_no="
                    + encodeURIComponent(
                        jobCardNo
                    ),
                    {
                        cache: "no-store"
                    }
                );

            var data =
                await response.json();

            if (
                !response.ok
                ||
                !data
                ||
                data.success !== true
            ) {
                return;
            }

            renderPanel(
                data.entries || []
            );

        } catch (error) {

            /*
             * History is supplementary UI.
             * Never interrupt normal JC workflow if it fails.
             */
            removePanel();
        }
    }


    if (
        typeof machineOeeFetchJcV1
        === "function"
    ) {

        var baseFetchHistoryV1 =
            machineOeeFetchJcV1;

        machineOeeFetchJcV1 =
            async function () {

                removePanel();

                var result =
                    await baseFetchHistoryV1.apply(
                        this,
                        arguments
                    );

                var jobCardNo = "";

                if (
                    typeof machineOeeCurrentFetchedJcV1
                    !== "undefined"
                    &&
                    machineOeeCurrentFetchedJcV1
                ) {

                    jobCardNo =
                        machineOeeCurrentFetchedJcV1.job_card_no
                        || "";
                }


                if (!jobCardNo) {

                    var input =
                        document.getElementById(
                            "machine-oee-jc-input"
                        );

                    jobCardNo =
                        input
                        ? input.value
                        : "";
                }


                window.setTimeout(
                    function () {

                        loadHistory(
                            jobCardNo
                        );

                    },
                    160
                );


                return result;
            };
    }


    /*
     * Remove stale history immediately if operator changes JC.
     */
    var jcInput =
        document.getElementById(
            "machine-oee-jc-input"
        );

    if (jcInput) {

        jcInput.addEventListener(
            "input",
            function () {
                removePanel();
            }
        );
    }

})();
/* OEE_JC_PREVIOUS_ENTRIES_UI_V1_END */


/* OEE_JC_HISTORY_PREFILL_V2_START */
/*
 * 1. Makes Previous OEE Entries table compact.
 *
 * 2. After a JC is STARTED, loads the latest COMPLETED + active
 *    OEE record for the SAME JC + SAME PROCESS and prefills:
 *
 *      Cycle Time
 *      Load / Unload Time
 *
 *    Values remain fully editable by the operator.
 *
 * Existing save, complete, loss and OEE calculation logic is
 * not changed.
 */
(function () {
    "use strict";

    var STYLE_ID =
        "oee-jc-history-compact-style-v2";


    function ensureCompactHistoryStyle() {

        if (
            document.getElementById(
                STYLE_ID
            )
        ) {
            return;
        }

        var style =
            document.createElement(
                "style"
            );

        style.id =
            STYLE_ID;

        style.textContent = [

            "#machine-oee-jc-history-v1 .oee-history-table-wrap-v1 {",
            "  overflow-x: auto;",
            "}",

            "#machine-oee-jc-history-v1 table {",
            "  width: 820px !important;",
            "  max-width: 100%;",
            "  min-width: 760px;",
            "  table-layout: fixed !important;",
            "}",

            "#machine-oee-jc-history-v1 th:nth-child(1),",
            "#machine-oee-jc-history-v1 td:nth-child(1) {",
            "  width: 130px !important;",
            "}",

            "#machine-oee-jc-history-v1 th:nth-child(2),",
            "#machine-oee-jc-history-v1 td:nth-child(2) {",
            "  width: 360px !important;",
            "}",

            "#machine-oee-jc-history-v1 th:nth-child(3),",
            "#machine-oee-jc-history-v1 td:nth-child(3) {",
            "  width: 70px !important;",
            "}",

            "#machine-oee-jc-history-v1 th:nth-child(4),",
            "#machine-oee-jc-history-v1 td:nth-child(4) {",
            "  width: 90px !important;",
            "}",

            "#machine-oee-jc-history-v1 th:nth-child(5),",
            "#machine-oee-jc-history-v1 td:nth-child(5) {",
            "  width: 120px !important;",
            "}",

            "#machine-oee-jc-history-v1 .oee-history-model-v1 {",
            "  max-width: 360px;",
            "}",

            "@media (max-width: 900px) {",

            "  #machine-oee-jc-history-v1 table {",
            "    width: 760px !important;",
            "  }",

            "}"

        ].join("\n");

        document.head.appendChild(
            style
        );
    }


    function normalizeProcessV2(
        value
    ) {

        return String(
            value
            || ""
        )
        .replace(/\s+/g, " ")
        .trim()
        .toLowerCase();
    }


    function numberValueV2(
        element
    ) {

        var value =
            Number(
                element
                ? element.value
                : 0
            );

        return Number.isFinite(value)
            ? value
            : 0;
    }


    function pad2V2(
        value
    ) {

        return String(
            Math.max(
                0,
                Number(value) || 0
            )
        ).padStart(
            2,
            "0"
        );
    }


    function dispatchValueEventsV2(
        element
    ) {

        if (!element) {
            return;
        }

        element.dispatchEvent(
            new Event(
                "input",
                {
                    bubbles: true
                }
            )
        );

        element.dispatchEvent(
            new Event(
                "change",
                {
                    bubbles: true
                }
            )
        );
    }


    function applyPreviousTimesV2(
        entry
    ) {

        if (!entry) {
            return false;
        }


        var cycleMin =
            document.getElementById(
                "machine-oee-cycle-min-v1"
            );

        var cycleSec =
            document.getElementById(
                "machine-oee-cycle-sec-v1"
            );

        var loadMin =
            document.getElementById(
                "machine-oee-load-min-v1"
            );

        var loadSec =
            document.getElementById(
                "machine-oee-load-sec-v1"
            );


        if (
            !cycleMin
            ||
            !cycleSec
            ||
            !loadMin
            ||
            !loadSec
        ) {
            return false;
        }


        /*
         * Never overwrite values already entered/restored
         * for the new running entry.
         */
        var cycleAlreadyEntered =
            numberValueV2(
                cycleMin
            ) > 0
            ||
            numberValueV2(
                cycleSec
            ) > 0;

        var loadAlreadyEntered =
            numberValueV2(
                loadMin
            ) > 0
            ||
            numberValueV2(
                loadSec
            ) > 0;


        if (!cycleAlreadyEntered) {

            cycleMin.value =
                Number(
                    entry.cycle_minutes
                    || 0
                );

            cycleSec.value =
                Number(
                    entry.cycle_seconds
                    || 0
                );

            dispatchValueEventsV2(
                cycleMin
            );

            dispatchValueEventsV2(
                cycleSec
            );
        }


        if (!loadAlreadyEntered) {

            loadMin.value =
                Number(
                    entry.load_unload_minutes
                    || 0
                );

            loadSec.value =
                Number(
                    entry.load_unload_seconds
                    || 0
                );

            dispatchValueEventsV2(
                loadMin
            );

            dispatchValueEventsV2(
                loadSec
            );
        }


        /*
         * V34/V111 visible editable inputs.
         *
         * Set the display explicitly as well, because the
         * hidden minute/second controls may have already
         * been moved into the Direct Entry workspace.
         */
        var cycleDisplay =
            document.getElementById(
                "oee-direct-cycle-hms-v34"
            );

        var loadDisplay =
            document.getElementById(
                "oee-direct-load-hms-v34"
            );


        if (
            cycleDisplay
            &&
            !cycleAlreadyEntered
        ) {

            cycleDisplay.value =
                pad2V2(
                    entry.cycle_minutes
                )
                + ":"
                + pad2V2(
                    entry.cycle_seconds
                )
                + ":00";
        }


        if (
            loadDisplay
            &&
            !loadAlreadyEntered
        ) {

            loadDisplay.value =
                pad2V2(
                    entry.load_unload_minutes
                )
                + ":"
                + pad2V2(
                    entry.load_unload_seconds
                )
                + ":00";
        }


        /*
         * Keep run object synchronized with the prefill.
         * This does NOT save anything to DB yet.
         */
        if (
            typeof machineOeeActiveRunV1
            !== "undefined"
            &&
            machineOeeActiveRunV1
        ) {

            if (!cycleAlreadyEntered) {

                machineOeeActiveRunV1
                    .cycle_minutes =
                    Number(
                        entry.cycle_minutes
                        || 0
                    );

                machineOeeActiveRunV1
                    .cycle_seconds =
                    Number(
                        entry.cycle_seconds
                        || 0
                    );
            }


            if (!loadAlreadyEntered) {

                machineOeeActiveRunV1
                    .load_unload_minutes =
                    Number(
                        entry.load_unload_minutes
                        || 0
                    );

                machineOeeActiveRunV1
                    .load_unload_seconds =
                    Number(
                        entry.load_unload_seconds
                        || 0
                    );
            }
        }


        return (
            !cycleAlreadyEntered
            ||
            !loadAlreadyEntered
        );
    }


    async function prefillFromHistoryV2(
        run
    ) {

        if (!run) {
            return;
        }


        var jobCardNo =
            String(
                run.job_card_no
                || ""
            ).trim();

        var processName =
            String(
                run.process_name
                || ""
            ).trim();


        if (
            !jobCardNo
            ||
            !processName
        ) {
            return;
        }


        try {

            var context =
                window.NMTG_MACHINE_OEE_CONTEXT
                || {};


            var machineId =
                Number(
                    context.machine_id
                    || 0
                );


            var itemName =
                String(
                    run.item_name
                    || ""
                ).trim();


            var params =
                new URLSearchParams({
                    machine_id:
                        String(machineId),

                    job_card_no:
                        jobCardNo,

                    item_name:
                        itemName,

                    process_name:
                        processName
                });


            var response =
                await fetch(
                    "/api/oee-machine/last-cycle-load?"
                    + params.toString(),
                    {
                        credentials:
                            "same-origin",

                        cache:
                            "no-store"
                    }
                );


            var data =
                await response.json();


            /*
             * The endpoint now does the matching: machine,
             * item and process are all applied server side,
             * with a same-job-card hit preferred over the
             * wider item + machine fallback.
             */
            if (
                !response.ok
                ||
                !data
                ||
                data.success !== true
                ||
                data.found !== true
            ) {
                return;
            }


            var previousEntry =
                data;


            if (!previousEntry) {
                return;
            }


            /*
             * Direct Entry controls are created/moved after
             * the running JC renderer. Retry briefly until
             * the final editable controls exist.
             */
            var attempts =
                0;

            var applyTimer =
                window.setInterval(
                    function () {

                        attempts += 1;

                        var applied =
                            applyPreviousTimesV2(
                                previousEntry
                            );


                        if (
                            applied
                            ||
                            attempts >= 12
                        ) {

                            if (applied) {
                                machineOeeShowCycleHintV1(
                                    previousEntry
                                );
                            }


                            window.clearInterval(
                                applyTimer
                            );
                        }

                    },
                    100
                );


        } catch (_) {

            /*
             * Timing history is convenience only.
             * Never interrupt production workflow.
             */
        }
    }


    /*
     * Run only AFTER Start creates/renders a RUNNING JC.
     */
    if (
        typeof machineOeeRenderRunningRunV1
        === "function"
    ) {

        var baseRunningHistoryPrefillV2 =
            machineOeeRenderRunningRunV1;


        machineOeeRenderRunningRunV1 =
            function (
                run
            ) {

                var result =
                    baseRunningHistoryPrefillV2.apply(
                        this,
                        arguments
                    );


                window.setTimeout(
                    function () {

                        prefillFromHistoryV2(
                            run
                        );

                    },
                    120
                );


                return result;
            };
    }


    ensureCompactHistoryStyle();

})();
/* OEE_JC_HISTORY_PREFILL_V2_END */


/* OEE_JC_HISTORY_COMPACT_UI_V3_START */
/*
 * UI ONLY.
 *
 * Converts Previous OEE Entries from a wide report-style
 * table into compact operator-friendly history rows.
 *
 * No API, database, Start, Complete, OEE, Cycle/Load prefill,
 * Loss or Process Master logic is changed.
 */
(function () {
    "use strict";

    var PANEL_ID =
        "machine-oee-jc-history-v1";

    var STYLE_ID =
        "oee-jc-history-compact-ui-v3";


    function escapeV3(value) {

        return String(
            value == null
                ? ""
                : value
        )
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
    }


    function ensureStyleV3() {

        if (
            document.getElementById(
                STYLE_ID
            )
        ) {
            return;
        }


        var style =
            document.createElement(
                "style"
            );

        style.id =
            STYLE_ID;

        style.textContent = [

            "#" + PANEL_ID + " {",
            "  border-radius: 10px;",
            "}",

            "#" + PANEL_ID + " .oee-history-table-wrap-v1 {",
            "  display: none !important;",
            "}",

            "#" + PANEL_ID + " .oee-history-list-v3 {",
            "  display: flex;",
            "  flex-direction: column;",
            "  gap: 6px;",
            "  padding: 8px 10px;",
            "}",

            "#" + PANEL_ID + " .oee-history-row-v3 {",
            "  display: flex;",
            "  align-items: stretch;",
            "  justify-content: flex-start;",
            "  gap: 8px;",
            "  min-height: 52px;",
            "  padding: 6px;",
            "  border: 1px solid #e8edf3;",
            "  border-radius: 8px;",
            "  background: #ffffff;",
            "}",

            "#" + PANEL_ID + " .oee-history-row-v3:first-child {",
            "  background: #fbfdff;",
            "  border-color: #dbe6f1;",
            "}",

            "#" + PANEL_ID + " .oee-history-cell-v3 {",
            "  display: flex;",
            "  flex-direction: column;",
            "  justify-content: center;",
            "  min-width: 0;",
            "  padding: 3px 8px;",
            "}",

            "#" + PANEL_ID + " .oee-history-cell-v3 + .oee-history-cell-v3 {",
            "  border-left: 1px solid #edf1f5;",
            "}",

            "#" + PANEL_ID + " .oee-history-label-v3 {",
            "  margin-bottom: 3px;",
            "  color: #94a3b8;",
            "  font-size: 9px;",
            "  font-weight: 700;",
            "  line-height: 1;",
            "  text-transform: uppercase;",
            "  letter-spacing: .05em;",
            "}",

            "#" + PANEL_ID + " .oee-history-value-v3 {",
            "  color: #334155;",
            "  font-size: 12px;",
            "  font-weight: 650;",
            "  line-height: 1.3;",
            "}",

            "#" + PANEL_ID + " .oee-history-jc-v3 {",
            "  flex: 0 0 125px;",
            "}",

            "#" + PANEL_ID + " .oee-history-jc-v3 .oee-history-value-v3 {",
            "  color: #173d68;",
            "  font-weight: 750;",
            "}",

            "#" + PANEL_ID + " .oee-history-model-v3 {",
            "  flex: 0 1 340px;",
            "  width: 340px;",
            "}",

            "#" + PANEL_ID + " .oee-history-model-v3 .oee-history-value-v3 {",
            "  overflow: hidden;",
            "  text-overflow: ellipsis;",
            "  white-space: nowrap;",
            "}",

            "#" + PANEL_ID + " .oee-history-qty-v3 {",
            "  flex: 0 0 70px;",
            "  text-align: center;",
            "  align-items: center;",
            "}",

            "#" + PANEL_ID + " .oee-history-time-v3 {",
            "  flex: 0 0 95px;",
            "  text-align: center;",
            "  align-items: center;",
            "}",

            "#" + PANEL_ID + " .oee-history-load-v3 {",
            "  flex: 0 0 120px;",
            "  text-align: center;",
            "  align-items: center;",
            "}",

            "#" + PANEL_ID + " .oee-history-qty-v3 .oee-history-value-v3,",
            "#" + PANEL_ID + " .oee-history-time-v3 .oee-history-value-v3,",
            "#" + PANEL_ID + " .oee-history-load-v3 .oee-history-value-v3 {",
            "  color: #0f2947;",
            "  font-weight: 750;",
            "}",

            "#" + PANEL_ID + " .oee-history-list-v3 .oee-history-extra-v1 {",
            "  display: none !important;",
            "}",

            "#" + PANEL_ID + ".expanded .oee-history-list-v3 .oee-history-extra-v1 {",
            "  display: flex !important;",
            "}",

            "#" + PANEL_ID + " .oee-history-foot-v1 {",
            "  padding: 6px 12px;",
            "}",

            "@media (max-width: 900px) {",

            "  #" + PANEL_ID + " .oee-history-row-v3 {",
            "    flex-wrap: wrap;",
            "  }",

            "  #" + PANEL_ID + " .oee-history-model-v3 {",
            "    flex: 1 1 280px;",
            "    width: auto;",
            "  }",

            "}"

        ].join("\n");


        document.head.appendChild(
            style
        );
    }


    function cellHtmlV3(
        className,
        label,
        value,
        title
    ) {

        return (
            '<div class="oee-history-cell-v3 '
            + className
            + '">'

            + '<span class="oee-history-label-v3">'
            + escapeV3(label)
            + '</span>'

            + '<strong class="oee-history-value-v3"'
            + (
                title
                    ? (
                        ' title="'
                        + escapeV3(title)
                        + '"'
                    )
                    : ""
            )
            + '>'

            + escapeV3(
                value || "-"
            )

            + '</strong>'

            + '</div>'
        );
    }


    function upgradePanelV3() {

        ensureStyleV3();


        var panel =
            document.getElementById(
                PANEL_ID
            );


        if (
            !panel
            ||
            panel.dataset.compactUiV3
            === "1"
        ) {
            return;
        }


        var table =
            panel.querySelector(
                "table"
            );


        if (!table) {
            return;
        }


        var rows =
            Array.from(
                table.querySelectorAll(
                    "tbody tr"
                )
            );


        if (!rows.length) {
            return;
        }


        var list =
            document.createElement(
                "div"
            );

        list.className =
            "oee-history-list-v3";


        rows.forEach(
            function (
                row
            ) {

                var cells =
                    row.querySelectorAll(
                        "td"
                    );


                if (cells.length < 5) {
                    return;
                }


                var jc =
                    String(
                        cells[0].textContent
                        || ""
                    ).trim();

                var model =
                    String(
                        cells[1].textContent
                        || ""
                    ).trim();

                var qty =
                    String(
                        cells[2].textContent
                        || ""
                    ).trim();

                var cycle =
                    String(
                        cells[3].textContent
                        || ""
                    ).trim();

                var load =
                    String(
                        cells[4].textContent
                        || ""
                    ).trim();


                var compactRow =
                    document.createElement(
                        "div"
                    );

                compactRow.className =
                    "oee-history-row-v3";


                if (
                    row.classList.contains(
                        "oee-history-extra-v1"
                    )
                ) {

                    compactRow.classList.add(
                        "oee-history-extra-v1"
                    );
                }


                compactRow.innerHTML =

                    cellHtmlV3(
                        "oee-history-jc-v3",
                        "JC No.",
                        jc
                    )

                    +

                    cellHtmlV3(
                        "oee-history-model-v3",
                        "Model",
                        model,
                        model
                    )

                    +

                    cellHtmlV3(
                        "oee-history-qty-v3",
                        "Qty",
                        qty
                    )

                    +

                    cellHtmlV3(
                        "oee-history-time-v3",
                        "Cycle",
                        cycle
                    )

                    +

                    cellHtmlV3(
                        "oee-history-load-v3",
                        "Load / Unload",
                        load
                    );


                list.appendChild(
                    compactRow
                );
            }
        );


        var tableWrap =
            panel.querySelector(
                ".oee-history-table-wrap-v1"
            );


        if (tableWrap) {

            tableWrap.insertAdjacentElement(
                "afterend",
                list
            );

        } else {

            panel.appendChild(
                list
            );
        }


        panel.dataset.compactUiV3 =
            "1";
    }


    var host =
        document.getElementById(
            "machine-oee-jc-result-v1"
        );


    if (host) {

        var observer =
            new MutationObserver(
                function () {

                    window.setTimeout(
                        upgradePanelV3,
                        0
                    );
                }
            );


        observer.observe(
            host,
            {
                childList: true,
                subtree: true
            }
        );
    }


    upgradePanelV3();

})();
/* OEE_JC_HISTORY_COMPACT_UI_V3_END */

/* OEE_LOSS_GRID_3X9_V1 */
(function () {

    const style =
        document.createElement(
            "style"
        );

    style.id =
        "oee-loss-grid-3x9-v1";

    style.textContent = `
        #oee-direct-loss-grid-v3 {
            display: grid !important;

            grid-template-columns:
                repeat(3, minmax(0, 1fr)) !important;

            grid-template-rows:
                repeat(9, auto);

            grid-auto-flow:
                column;

            gap:
                7px 10px;
        }

        @media (max-width: 1100px) {

            #oee-direct-loss-grid-v3 {
                grid-template-columns:
                    repeat(2, minmax(0, 1fr)) !important;

                grid-template-rows:
                    none;

                grid-auto-flow:
                    row;
            }

        }

        @media (max-width: 760px) {

            #oee-direct-loss-grid-v3 {
                grid-template-columns:
                    1fr !important;

                grid-template-rows:
                    none;

                grid-auto-flow:
                    row;
            }

        }
    `;

    document.head.appendChild(
        style
    );

})();


/* ==========================================================
   PREV_END_AS_START_V1
   Pre-fill Start Time from the previous entry's end time on
   this machine. Safe to call repeatedly: directInitV3 fires
   on timeouts and on a MutationObserver.
   ========================================================== */

var machineOeeChainedStartKeyV1 = "";
var machineOeeChainedStartValV1 = "";
var machineOeeChainedStartJcV1 = "";
var machineOeeChainedStartBusyV1 = false;


var machineOeeStartTouchedV1 = false;
var machineOeeStartFillingV1 = false;


var machineOeeStartFilledOnceV1 = false;


function machineOeeChainedStartFillV1() {

    /*
     * This is a pre-fill, not a value we maintain.
     *
     * directInitV3 runs continuously from a MutationObserver,
     * so without this guard the field is rewritten on every
     * pass and the operator can never clear it.
     */
    if (machineOeeStartFilledOnceV1) {
        return;
    }


    const el =
        document.getElementById(
            "oee-direct-start-time-v3"
        );


    if (!el) {
        return;
    }


    if (
        String(
            el.value
            || ""
        ).trim()
    ) {
        return;
    }


    if (!machineOeeChainedStartValV1) {
        return;
    }


    /*
     * Set the flag before writing, so the input event we
     * fire below cannot loop back in here.
     */
    machineOeeStartFilledOnceV1 = true;
    machineOeeStartTouchedV1 = false;


    el.value =
        machineOeeChainedStartValV1;


    el.dispatchEvent(
        new Event(
            "input",
            { bubbles: true }
        )
    );


    el.dispatchEvent(
        new Event(
            "change",
            { bubbles: true }
        )
    );


    /*
     * From here on any edit, including clearing the box,
     * also stops the separate restore in directLoadContextV3.
     */
    el.addEventListener(
        "input",
        function () {
            machineOeeStartTouchedV1 = true;
        }
    );


    const hintEl =
        document.getElementById(
            "oee-direct-start-hint-v1"
        );


    if (hintEl) {

        hintEl.textContent =
            "Carried from previous entry on this machine"
            + (
                machineOeeChainedStartJcV1
                    ? " (JC " + machineOeeChainedStartJcV1 + ")"
                    : ""
            )
            + ". You can change it.";


        hintEl.style.display = "block";
    }
}


async function machineOeeApplyChainedStartV1() {

    const startInput =
        document.getElementById(
            "oee-direct-start-time-v3"
        );


    if (!startInput) {
        return;
    }


    if (
        String(
            startInput.value
            || ""
        ).trim()
    ) {
        return;
    }


    const context =
        window.NMTG_MACHINE_OEE_CONTEXT
        || {};


    const machineId =
        Number(
            context.machine_id
            || 0
        );


    const shiftName =
        String(
            document.getElementById(
                "machine-oee-shift-v1"
            )?.value
            || ""
        ).trim();


    const entryDate =
        String(
            document.getElementById(
                "oee-ui-date-v58"
            )?.value
            || ""
        ).trim();


    if (
        !machineId
        ||
        !shiftName
        ||
        !entryDate
    ) {
        return;
    }


    const key =
        machineId
        + "|"
        + entryDate
        + "|"
        + shiftName;


    /*
     * Answer already known for this machine/date/shift.
     * Re-apply without touching the network: the form wipes
     * this field every time it reloads its context.
     */
    if (machineOeeChainedStartKeyV1 === key) {
        machineOeeChainedStartFillV1();
        return;
    }


    if (machineOeeChainedStartBusyV1) {
        return;
    }


    machineOeeChainedStartBusyV1 = true;


    try {

        const params =
            new URLSearchParams({
                machine_id:
                    String(machineId),

                entry_date:
                    entryDate,

                shift_name:
                    shiftName
            });


        const response =
            await fetch(
                "/api/oee-machine/last-end-time?"
                + params.toString(),
                {
                    method:
                        "GET",

                    credentials:
                        "same-origin",

                    cache:
                        "no-store"
                }
            );


        const data =
            await response.json();


        if (
            !response.ok
            ||
            data.success === false
        ) {
            return;
        }


        machineOeeChainedStartKeyV1 =
            key;

        machineOeeChainedStartValV1 =
            String(
                data.last_end
                || ""
            ).trim();

        machineOeeChainedStartJcV1 =
            String(
                data.source_jc
                || ""
            ).trim();


        machineOeeChainedStartFillV1();

    } catch (_) {
    } finally {
        machineOeeChainedStartBusyV1 = false;
    }
}


/* ==========================================================
   CYCLE_LOAD_SOURCE_HINT_V1
   Shows where an auto-filled cycle time came from. Looser
   matches are coloured more strongly, because a value taken
   from another process is the one most worth checking.
   ========================================================== */

function machineOeeShowCycleHintV1(data) {

    if (!data) {
        return;
    }


    var display =
        document.getElementById(
            "oee-direct-cycle-hms-v34"
        );


    if (!display) {
        return;
    }


    var hint =
        document.getElementById(
            "oee-direct-cycle-hint-v1"
        );


    if (!hint) {

        hint =
            document.createElement(
                "div"
            );

        hint.id =
            "oee-direct-cycle-hint-v1";

        hint.style.cssText =
            "margin-top:4px;font-size:11px;line-height:1.35;";

        if (display.parentNode) {

            display.parentNode.insertBefore(
                hint,
                display.nextSibling
            );
        }
    }


    var tier =
        String(
            data.tier
            || ""
        );

    var jc =
        String(
            data.source_jc
            || "-"
        );

    var mc =
        String(
            data.source_machine
            || "another machine"
        );

    var pr =
        String(
            data.source_process
            || "-"
        );


    var txt = "";
    var colour = "#2490ef";


    if (tier === "job_card") {

        txt =
            "Carried from an earlier entry on this job card.";

    } else if (tier === "item_machine") {

        txt =
            "From JC " + jc + " on this machine.";

    } else if (tier === "item_any_machine") {

        txt =
            "From " + mc + " (JC " + jc
            + "). Different machine - check before saving.";

        colour = "#ffa00a";

    } else if (tier === "item_only") {

        txt =
            "From " + mc + ", process " + pr
            + ". Different process - check before saving.";

        colour = "#ff5858";
    }


    hint.textContent = txt;
    hint.style.color = colour;
    hint.style.display = txt ? "block" : "none";
}


/* ==========================================================
   CYCLE_LOAD_CARRY_V1
   Fills Cycle Time and Load/Unload from a previous entry.

   Hangs off directInitV3 rather than the running-run
   renderer, because that renderer is not reliably called
   when a job is already running on page load.
   ========================================================== */

var machineOeeCycleKeyV1 = "";
var machineOeeCycleDataV1 = null;
var machineOeeCycleBusyV1 = false;


function machineOeeCycleNumV1(el) {

    var n =
        Number(
            String(
                el.value
                || ""
            ).trim()
        );


    return isFinite(n) ? n : 0;
}


function machineOeeCycleFillV1() {

    var data =
        machineOeeCycleDataV1;


    if (!data) {
        return false;
    }


    var cMin =
        document.getElementById(
            "machine-oee-cycle-min-v1"
        );

    var cSec =
        document.getElementById(
            "machine-oee-cycle-sec-v1"
        );

    var lMin =
        document.getElementById(
            "machine-oee-load-min-v1"
        );

    var lSec =
        document.getElementById(
            "machine-oee-load-sec-v1"
        );


    if (
        !cMin
        ||
        !cSec
        ||
        !lMin
        ||
        !lSec
    ) {
        return false;
    }


    var changed = false;


    /*
     * Never overwrite a value already present.
     */
    if (
        machineOeeCycleNumV1(cMin) <= 0
        &&
        machineOeeCycleNumV1(cSec) <= 0
    ) {

        cMin.value =
            Number(
                data.cycle_minutes
                || 0
            );

        cSec.value =
            Number(
                data.cycle_seconds
                || 0
            );

        changed = true;
    }


    if (
        machineOeeCycleNumV1(lMin) <= 0
        &&
        machineOeeCycleNumV1(lSec) <= 0
    ) {

        lMin.value =
            Number(
                data.load_unload_minutes
                || data.load_minutes
                || 0
            );

        lSec.value =
            Number(
                data.load_unload_seconds
                || data.load_seconds
                || 0
            );

        changed = true;
    }


    if (!changed) {
        return false;
    }


    [cMin, cSec, lMin, lSec].forEach(
        function (el) {

            el.dispatchEvent(
                new Event(
                    "input",
                    { bubbles: true }
                )
            );

            el.dispatchEvent(
                new Event(
                    "change",
                    { bubbles: true }
                )
            );
        }
    );


    /*
     * Redraw the visible boxes from the hidden fields.
     * Setting the hidden inputs alone leaves the display
     * showing its old value.
     */
    if (
        typeof window.machineOeeWireDurationsV34
        === "function"
    ) {
        window.machineOeeWireDurationsV34();
    }


    if (
        typeof machineOeeShowCycleHintV1
        === "function"
    ) {
        machineOeeShowCycleHintV1(data);
    }


    return true;
}


async function machineOeeApplyCarriedCycleLoadV1() {

    if (
        !document.getElementById(
            "machine-oee-cycle-min-v1"
        )
    ) {
        return;
    }


    var run = null;


    try {

        run =
            (
                typeof machineOeeActiveRunV1 !== "undefined"
                && machineOeeActiveRunV1
            )
            ||
            (
                typeof machineOeePendingRunV1 !== "undefined"
                && machineOeePendingRunV1
            )
            || null;

    } catch (_) {
        run = null;
    }


    if (!run) {
        return;
    }


    var context =
        window.NMTG_MACHINE_OEE_CONTEXT
        || {};


    var machineId =
        Number(
            context.machine_id
            || 0
        );

    var jobCardNo =
        String(
            run.job_card_no
            || ""
        ).trim();

    var itemName =
        String(
            run.item_name
            || ""
        ).trim();

    var processName =
        String(
            run.process_name
            || ""
        ).trim();


    if (
        !machineId
        ||
        !processName
    ) {
        return;
    }


    var key =
        machineId
        + "|" + jobCardNo
        + "|" + itemName
        + "|" + processName;


    if (machineOeeCycleKeyV1 === key) {
        machineOeeCycleFillV1();
        return;
    }


    if (machineOeeCycleBusyV1) {
        return;
    }


    machineOeeCycleBusyV1 = true;


    try {

        var params =
            new URLSearchParams({
                machine_id:
                    String(machineId),

                job_card_no:
                    jobCardNo,

                item_name:
                    itemName,

                process_name:
                    processName
            });


        var response =
            await fetch(
                "/api/oee-machine/last-cycle-load?"
                + params.toString(),
                {
                    credentials:
                        "same-origin",

                    cache:
                        "no-store"
                }
            );


        var data =
            await response.json();


        machineOeeCycleKeyV1 = key;


        if (
            !response.ok
            ||
            data.success !== true
            ||
            data.found !== true
        ) {
            machineOeeCycleDataV1 = null;
            return;
        }


        machineOeeCycleDataV1 = data;

        machineOeeCycleFillV1();

    } catch (_) {
    } finally {
        machineOeeCycleBusyV1 = false;
    }
}


/*
 * JC_ROW_V2_WIRE_V2
 *
 * Row: JC No. | Item | Process / Setup multi-select.
 * Relocates #machine-oee-process-change-v1 (so the Start
 * payload and machineOeeProcessChangeSelectionsV1() are
 * untouched), flattens its "Process Route" card into one
 * field, and strips the green card down to the Start row.
 */
(function () {

    if (window.__jcRowV2WiredV2) {
        return;
    }

    window.__jcRowV2WiredV2 = true;


    var CSS_ID = "jc-row-v2-css-v2";


    if (!document.getElementById(CSS_ID)) {

        var st = document.createElement("style");
        st.id = CSS_ID;

        st.textContent = [

            "#machine-oee-process-select-v2.has-proc-v2 {",
            "  border: 0 !important; background: transparent !important;",
            "  padding: 0 !important; min-height: 0 !important;",
            "  box-shadow: none !important;",
            "}",

            "#machine-oee-process-select-v2 #machine-oee-process-change-v1 {",
            "  margin-top: 0 !important;",
            "}",

            "#machine-oee-process-select-v2 .pc-section-v1 {",
            "  background: transparent !important; border: 0 !important;",
            "  border-radius: 0 !important; padding: 0 !important;",
            "  margin: 0 !important;",
            "}",

            "#machine-oee-process-select-v2 .pc-section-title-v1 {",
            "  display: none !important;",
            "}",

            "/* PROC_FULL_WIDTH_V1 */",

            "#machine-oee-process-select-v2 {",
            "  width: 100% !important; display: block !important;",
            "  box-sizing: border-box !important;",
            "}",

            "#machine-oee-process-select-v2 #machine-oee-process-change-v1 {",
            "  width: 100% !important; display: block !important;",
            "}",

            "#machine-oee-process-select-v2 .pc-section-v1 {",
            "  width: 100% !important; display: block !important;",
            "}",

            "#machine-oee-process-select-v2 .pc-select-box-v1 {",
            "  width: 100% !important;",
            "  min-height: 44px !important; font-size: 13px !important;",
            "  padding: 6px 32px 6px 12px !important;",
            "  border-radius: 8px !important;",
            "}",

            ".jc-state-v1.success.jc-trim-v2 {",
            "  background: transparent !important; border: 0 !important;",
            "  box-shadow: none !important; padding: 0 !important;",
            "}",

            ".jc-state-v1.success.jc-trim-v2 .jc-state-head-v1 {",
            "  display: none !important;",
            "}",

            "#machine-oee-qty-note-v2 {",
            "  margin-top: 6px; font-size: 12px; font-weight: 600;",
            "  color: #475569;",
            "}",

            "#machine-oee-qty-note-v2 b { color: #0f172a; }"

        ].join("\n");

        document.head.appendChild(st);
    }


    function tileLabelV2(tile) {

        var s = tile.querySelector("span");

        return String(
            (s && s.textContent)
            || ""
        ).trim().toLowerCase();
    }


    /*
     * Strip the green card. A tile holding a control is the
     * split-qty / stage selector, so it is left alone.
     */
    function jcRowV2TrimCardV1() {

        var card =
            document.querySelector(
                ".jc-state-v1.success"
            );


        if (!card) {
            return null;
        }


        card.classList.add("jc-trim-v2");


        var info = { item: "", qty: "" };


        var tiles =
            card.querySelectorAll(
                ".jc-state-grid-v1 .jc-info-v1"
            );


        for (var i = 0; i < tiles.length; i++) {

            var t = tiles[i];

            if (t.querySelector("select, input")) {
                continue;
            }

            var label  = tileLabelV2(t);
            var strong = t.querySelector("strong");

            var val =
                String(
                    (strong && strong.textContent)
                    || ""
                ).trim();


            if (label === "item") {
                info.item = val;
                t.style.display = "none";
                continue;
            }

            if (label.indexOf("qty") >= 0) {
                info.qty = val;
                t.style.display = "none";
                continue;
            }

            if (label.indexOf("current process") >= 0) {
                t.style.display = "none";
            }
        }


        var grid =
            card.querySelector(".jc-state-grid-v1");


        if (grid) {

            var all = grid.querySelectorAll(".jc-info-v1");
            var visible = 0;

            for (var j = 0; j < all.length; j++) {
                if (all[j].style.display !== "none") {
                    visible++;
                }
            }

            grid.style.display = visible ? "" : "none";
        }


        return info;
    }


    function jcRowV2QtyNoteV1(qty) {

        var box =
            document.getElementById(
                "machine-oee-jc-input"
            );


        if (!box || !box.parentElement) {
            return;
        }


        var note =
            document.getElementById(
                "machine-oee-qty-note-v2"
            );


        if (!qty) {
            if (note) {
                note.style.display = "none";
            }
            return;
        }


        if (!note) {
            note = document.createElement("div");
            note.id = "machine-oee-qty-note-v2";
            box.parentElement.appendChild(note);
        }


        note.style.display = "";

        note.innerHTML =
            "Available qty: <b>"
            + String(qty).replace(/[<>&]/g, "")
            + "</b>";
    }


    function jcRowV2ItemNameV1(fallback) {

        try {

            var card =
                (
                    typeof machineOeeCurrentFetchedJcV1
                    !== "undefined"
                )
                    ? machineOeeCurrentFetchedJcV1
                    : null;


            if (card && card.item_name) {
                return String(card.item_name).trim();
            }

        } catch (_) {}


        return String(fallback || "").trim();
    }


    function jcRowV2ApplyItemV1(fallback) {

        var cell =
            document.getElementById(
                "machine-oee-jc-item-v2"
            );


        if (!cell) {
            return;
        }


        var name = jcRowV2ItemNameV1(fallback);

        cell.textContent =
            (name && name !== "-")
                ? name
                : "\u2014";
    }


    /*
     * A re-fetch rebuilds the placeholder div inside the card,
     * so there can briefly be two nodes with the same id. The
     * one outside the host is always the fresh one.
     */
    function jcRowV2MountProcessV1() {

        var host =
            document.getElementById(
                "machine-oee-process-select-v2"
            );


        if (!host) {
            return false;
        }


        var nodes =
            document.querySelectorAll(
                "#machine-oee-process-change-v1"
            );


        var inside  = null;
        var outside = null;


        for (var i = 0; i < nodes.length; i++) {
            if (host.contains(nodes[i])) {
                inside = nodes[i];
            } else {
                outside = nodes[i];
            }
        }


        if (outside) {

            if (inside && inside.parentElement) {
                inside.parentElement.removeChild(inside);
            }

            host.innerHTML = "";
            host.appendChild(outside);
            host.classList.add("has-proc-v2");

            return true;
        }


        if (inside) {
            host.classList.add("has-proc-v2");
            return true;
        }


        host.classList.remove("has-proc-v2");

        if (!host.innerHTML.trim()) {
            host.innerHTML =
                '<span style="color:#94a3b8;font-size:13px;">'
                + "Fetch a JC first</span>";
        }

        return false;
    }


    function jcRowV2SyncV1() {

        var info = jcRowV2TrimCardV1();

        jcRowV2ApplyItemV1(info && info.item);
        jcRowV2QtyNoteV1("");

        jcRowV2MountProcessV1();


        var host =
            document.getElementById(
                "machine-oee-process-select-v2"
            );


        var filled =
            host
            && host.querySelector(".pc-select-box-v1");


        if (filled) {
            return;
        }


        try {

            var box =
                document.getElementById(
                    "machine-oee-jc-input"
                );


            var jc =
                String(
                    (box && box.value)
                    || ""
                ).trim();


            if (
                jc
                &&
                typeof machineOeeLoadProcessChangeV1
                === "function"
            ) {
                machineOeeLoadProcessChangeV1(
                    jc,
                    "current"
                );
            }

        } catch (_) {}
    }


    function jcRowV2BurstV1() {

        [0, 120, 300, 650, 1200, 2000, 3000].forEach(
            function (ms) {
                setTimeout(jcRowV2SyncV1, ms);
            }
        );
    }


    document.addEventListener(
        "click",
        function (ev) {

            var t = ev.target;

            if (
                t
                && t.closest
                && t.closest("#machine-oee-fetch-btn")
            ) {
                jcRowV2BurstV1();
            }
        },
        true
    );


    document.addEventListener(
        "keydown",
        function (ev) {

            if (ev.key !== "Enter") {
                return;
            }

            var t = ev.target;

            if (t && t.id === "machine-oee-jc-input") {
                jcRowV2BurstV1();
            }
        },
        true
    );


    function jcRowV2HookFetchV1() {

        var orig = window.machineOeeFetchJcV1;

        if (
            typeof orig !== "function"
            || orig.__jcRowV2 === true
        ) {
            return;
        }


        var wrapped = function () {

            var out = orig.apply(this, arguments);

            if (out && typeof out.then === "function") {
                out.then(jcRowV2BurstV1, jcRowV2BurstV1);
            } else {
                jcRowV2BurstV1();
            }

            return out;
        };


        wrapped.__jcRowV2 = true;
        window.machineOeeFetchJcV1 = wrapped;
    }


    jcRowV2HookFetchV1();
    setTimeout(jcRowV2HookFetchV1, 500);
    jcRowV2BurstV1();

})();


/*
 * JC_ROW_V2_RUNCARD_V4
 *
 * V3 hid "any empty child" of the details card, which also
 * hid #machine-oee-production-entry-v1 and broke the activity
 * dropdown. Nothing is hidden by shape any more: only the
 * details block, its heading, and the card itself, and the
 * card only when it provably does not hold the OEE Entry.
 */
(function () {

    if (window.__jcRowV2RunCardV4) {
        return;
    }

    window.__jcRowV2RunCardV4 = true;


    var SLOT_ID = "machine-oee-void-slot-v2";
    var CSS_ID  = "jc-row-v2-runcard-css-v4";


    /*
     * If a card contains any of these it is a real working
     * section and must never be hidden.
     */
    var KEEP_SEL =
        "#oee-direct-start-time-v3,"
        + " #machine-oee-production-entry-v1,"
        + " #oee-activity-body-v81,"
        + " .jcrow-v2,"
        + " .oee-direct-section-v3";


    if (!document.getElementById(CSS_ID)) {

        var st = document.createElement("style");
        st.id = CSS_ID;

        st.textContent = [
            "#" + SLOT_ID + " {",
            "  position: absolute; top: 14px; right: 16px;",
            "  z-index: 5;",
            "}",

            "#" + SLOT_ID + ":empty { display: none; }",

            "/* JCV2_VOID_BTN_V1 */",

            ".jcv2-void-btn {",
            "  display: inline-flex; align-items: center; gap: 6px;",
            "  padding: 6px 12px; font-size: 12px; font-weight: 600;",
            "  line-height: 1; color: #dc2626; background: #fff;",
            "  border: 1px solid #fecaca; border-radius: 6px;",
            "  cursor: pointer; text-decoration: none;",
            "  font-family: inherit;",
            "  transition: background .12s, border-color .12s;",
            "}",

            ".jcv2-void-btn:hover {",
            "  background: #fef2f2; border-color: #fca5a5;",
            "}",

            ".jcv2-void-btn:disabled {",
            "  opacity: .55; cursor: default;",
            "}",

            ".jcv2-void-btn i { font-size: 12px; }",

            "#machine-oee-process-select-v2 .run-proc-v2 {",
            "  font-size: 13px; font-weight: 600; color: #0f172a;",
            "}"
        ].join("\n");

        document.head.appendChild(st);
    }


    function escV2(s) {
        var d = document.createElement("div");
        d.appendChild(document.createTextNode(s || ""));
        return d.innerHTML;
    }


    function runObjV2() {

        try {

            return (
                (
                    typeof machineOeeActiveRunV1 !== "undefined"
                    && machineOeeActiveRunV1
                )
                ||
                (
                    typeof machineOeePendingRunV1 !== "undefined"
                    && machineOeePendingRunV1
                )
                || null
            );

        } catch (_) {
            return null;
        }
    }


    function detValueV2(det, rx) {

        var nodes =
            det.querySelectorAll(
                "div, span, label, strong, p"
            );


        for (var i = 0; i < nodes.length; i++) {

            var n = nodes[i];
            var t = String(n.textContent || "").trim();

            if (!t || t.length > 40) {
                continue;
            }

            if (!rx.test(t)) {
                continue;
            }


            var sib = n.nextElementSibling;

            if (sib) {

                var sv =
                    String(
                        sib.value
                        || sib.textContent
                        || ""
                    ).trim();

                if (sv) {
                    return sv;
                }
            }


            var tile = n.parentElement;

            if (!tile) {
                continue;
            }


            var kids = tile.children;

            for (var j = 0; j < kids.length; j++) {

                if (kids[j] === n) {
                    continue;
                }

                var kv =
                    String(
                        kids[j].value
                        || kids[j].textContent
                        || ""
                    ).trim();

                if (kv) {
                    return kv;
                }
            }
        }


        return "";
    }


    function jcRowV2FillFromRunV1(det) {

        var run = runObjV2();


        var item =
            String(
                (run && (run.item_name || run.item))
                || ""
            ).trim()
            || detValueV2(det, /^item\s*\/?\s*model$/i)
            || detValueV2(det, /^item$/i);


        var proc =
            String(
                (
                    run
                    && (run.process_name || run.current_process)
                )
                || ""
            ).trim();


        if (!proc) {

            var pi =
                det.querySelector(".oee-process-input-v58");

            proc = String((pi && pi.value) || "").trim();
        }


        if (!proc) {
            proc = detValueV2(det, /^current process$/i);
        }


        var cell =
            document.getElementById(
                "machine-oee-jc-item-v2"
            );


        if (cell && item && cell.textContent.trim() !== item) {
            cell.textContent = item;
        }


        var host =
            document.getElementById(
                "machine-oee-process-select-v2"
            );


        if (!host || !proc) {
            return;
        }


        if (host.querySelector(".pc-tag-v1")) {
            return;
        }


        if (host.getAttribute("data-run-proc-v2") === proc) {
            return;
        }


        host.setAttribute("data-run-proc-v2", proc);
        host.classList.remove("has-proc-v2");

        host.innerHTML =
            '<span class="run-proc-v2">'
            + escV2(proc)
            + "</span>";
    }


    function directChildOfV2(card, node) {

        var n = node;

        while (
            n
            && n.parentElement
            && n.parentElement !== card
        ) {
            n = n.parentElement;
        }

        return (n && n.parentElement === card) ? n : null;
    }


    function jcRowV2SlotV1() {

        var row = document.querySelector(".jcrow-v2");

        if (!row) {
            return null;
        }


        var sec = row.closest("section") || row.parentElement;

        if (!sec) {
            return null;
        }


        if (sec.style.position !== "relative") {
            sec.style.position = "relative";
        }


        var slot = document.getElementById(SLOT_ID);


        if (!slot) {
            slot = document.createElement("div");
            slot.id = SLOT_ID;
            sec.appendChild(slot);
            return slot;
        }


        if (slot.parentElement !== sec) {
            sec.appendChild(slot);
        }


        return slot;
    }


    /*
     * The two render branches ship this control with different
     * markup and different inline styles. Flatten both to one
     * look, once per element, so the app is still free to
     * change its text while a cancel is in flight.
     */
    function jcRowV2NormalizeVoidV2(ctl) {

        if (ctl.getAttribute("data-jcv2-styled") === "1") {
            return;
        }

        ctl.setAttribute("data-jcv2-styled", "1");

        ctl.removeAttribute("style");
        ctl.className = "jcv2-void-btn";

        ctl.title =
            "Cancel this entry if the job card is wrong";

        ctl.innerHTML =
            '<i class="fa fa-times-circle" aria-hidden="true"></i>'
            + "<span>Cancel Wrong JC</span>";
    }


    function jcRowV2MoveVoidBtnV1(card) {

        var ctl   = null;
        var cands = card.querySelectorAll("button, a");


        for (var i = 0; i < cands.length; i++) {

            var txt =
                String(cands[i].textContent || "")
                    .toLowerCase();

            if (txt.indexOf("wrong jc") >= 0) {
                ctl = cands[i];
                break;
            }
        }


        if (!ctl) {
            return;
        }


        jcRowV2NormalizeVoidV2(ctl);


        var slot = jcRowV2SlotV1();

        if (!slot || ctl.parentElement === slot) {
            return;
        }


        slot.innerHTML = "";
        slot.appendChild(ctl);
    }


    function hideV2(el) {

        if (el && el.style.display !== "none") {
            el.style.display = "none";
            el.setAttribute("data-jcv2-hid", "1");
        }
    }


    /*
     * JCV2_RESET_V1
     *
     * Everything this block hides or relocates must be undone
     * the moment the run card is gone. Hiding one-way left a
     * dead display:none on the card the next render reuses,
     * which is why Start disappeared after an error, and the
     * relocated cancel button outlived the container the app
     * empties, which is why it stuck on "Cancelling...".
     */
    function jcRowV2ResetV1() {

        var hid =
            document.querySelectorAll(
                '[data-jcv2-hid="1"]'
            );


        for (var i = 0; i < hid.length; i++) {
            hid[i].style.display = "";
            hid[i].removeAttribute("data-jcv2-hid");
        }


        var slot = document.getElementById(SLOT_ID);

        if (slot && slot.firstChild) {
            slot.innerHTML = "";
        }


        var host =
            document.getElementById(
                "machine-oee-process-select-v2"
            );


        if (!host) {
            return;
        }


        if (host.getAttribute("data-run-proc-v2")) {
            host.removeAttribute("data-run-proc-v2");
        }


        /*
         * Put the placeholder back only if the static run text
         * is all that is in there. A live dropdown stays.
         */
        if (
            host.querySelector(".run-proc-v2")
            &&
            !host.querySelector(".pc-select-box-v1")
        ) {
            host.classList.remove("has-proc-v2");
            host.innerHTML =
                '<span style="color:#94a3b8;">'
                + "Fetch a JC first</span>";
        }
    }


    function jcRowV2TrimRunCardV1() {

        var det =
            document.querySelector(
                ".oee-ui-jc-details-v58"
            );


        if (!det) {
            jcRowV2ResetV1();
            return;
        }


        jcRowV2FillFromRunV1(det);


        var card = det.parentElement;

        if (!card) {
            return;
        }


        jcRowV2MoveVoidBtnV1(card);

        hideV2(det);


        var head =
            card.querySelector(".machine-running-head-v1")
            || card.querySelector("h3");


        if (head) {
            hideV2(directChildOfV2(card, head));
        }


        /*
         * Hide the card only when it holds nothing the operator
         * still needs. No shape-based guessing.
         */
        if (!card.querySelector(KEEP_SEL)) {
            hideV2(card);
        }
    }


    window.__jcRowV2TrimRunCardV1 = jcRowV2TrimRunCardV1;


    var pending = null;


    function scheduleV2() {

        if (pending) {
            return;
        }

        pending = setTimeout(
            function () {
                pending = null;
                try {
                    jcRowV2TrimRunCardV1();
                } catch (_) {}
            },
            120
        );
    }


    try {

        new MutationObserver(scheduleV2)
            .observe(
                document.body,
                { childList: true, subtree: true }
            );

    } catch (_) {}


    [0, 200, 600, 1200, 2500].forEach(
        function (ms) {
            setTimeout(scheduleV2, ms);
        }
    );

})();


/*
 * COMBINED_SETUP_WIRE_V2
 *
 * The Process / Setup dropdown feeds two buckets:
 * change_current (the first pick) and change_next (the rest).
 * change_next is the INSERT path, which refuses a process
 * already on the route, so picking two existing route stages
 * failed before the combined-setup code was reached.
 *
 * Two or more picks is a Combined Setup, so the names go to
 * combined_processes and change_next is emptied. A single pick
 * keeps the old behaviour untouched.
 */
(function () {

    if (window.__combineSetupWireV2) {
        return;
    }

    window.__combineSetupWireV2 = true;


    var orig =
        window.machineOeeProcessChangeSelectionsV1;


    if (typeof orig !== "function") {
        return;
    }


    function rawPicksV2() {

        var sel = orig() || {};
        var out = [];


        [
            "change_current",
            "change_next"
        ].forEach(function (key) {

            var arr =
                Array.isArray(sel[key])
                    ? sel[key]
                    : [];


            arr.forEach(function (value) {

                var name =
                    String(value || "").trim();


                if (
                    name
                    && out.indexOf(name) < 0
                ) {
                    out.push(name);
                }
            });
        });


        return out;
    }


    /*
     * COMBINED_SETUP_ROUTE_RULE_V3
     *
     * A Combined Setup may only span processes already defined
     * on this job card's route. A process that is not on the
     * route is an ADD, never part of a combine, so the two
     * intents never mix inside one payload and the "already on
     * this job card's route" refusal becomes unreachable.
     *
     * Route order, not click order, decides the sequence, which
     * is what the server validates against.
     */
    function routeOrderV3() {

        var data = window.__oeeRouteDataV1;

        if (!data || !data.route) {
            return null;
        }


        var map = {};


        for (var i = 0; i < data.route.length; i++) {

            var r = data.route[i];

            map[
                String(r.process_name || "")
                    .trim()
                    .toLowerCase()
            ] = r.position || (i + 1);
        }


        return map;
    }


    function splitPicksV3() {

        var picks = rawPicksV2();
        var order = routeOrderV3();


        var onRoute = [];
        var toAdd = [];


        picks.forEach(function (name) {

            var key =
                String(name).trim().toLowerCase();


            if (
                order
                && Object.prototype.hasOwnProperty.call(
                    order,
                    key
                )
            ) {
                onRoute.push({
                    name: name,
                    pos: order[key]
                });

            } else {
                toAdd.push(name);
            }
        });


        onRoute.sort(function (a, b) {
            return a.pos - b.pos;
        });


        return {
            combined: onRoute.map(function (x) {
                return x.name;
            }),
            add: toAdd,
            known: !!order
        };
    }


    window.machineOeeCombinedSetupDraftV1Payload =
        function () {

            try {

                var split = splitPicksV3();


                /*
                 * No route data yet: fall back to the old
                 * count rule rather than silently sending
                 * nothing.
                 */
                if (!split.known) {

                    var picks = rawPicksV2();

                    return (picks.length >= 2)
                        ? picks
                        : null;
                }


                return (split.combined.length >= 2)
                    ? split.combined
                    : null;

            } catch (_) {
                return null;
            }
        };


    var wrapped = function () {

        var sel = orig.apply(this, arguments) || {};


        try {

            var split = splitPicksV3();


            if (!split.known) {

                if (rawPicksV2().length >= 2) {

                    var legacy = {};

                    for (var lk in sel) {
                        legacy[lk] = sel[lk];
                    }

                    legacy.change_next = [];

                    return legacy;
                }

                return sel;
            }


            var copy = {};

            for (var key in sel) {
                copy[key] = sel[key];
            }


            /* route picks combine, new names insert */
            copy.change_next = split.add;


            if (split.combined.length >= 1) {

                var runStage =
                    window.machineOeeSelectedRunProcessV1
                        ? window.machineOeeSelectedRunProcessV1()
                        : "";

                /*
                 * The stage is already named by process_name,
                 * so asking for a promotion as well is what
                 * triggered the refusal. An empty stage still
                 * needs the promotion.
                 */
                copy.change_current =
                    runStage
                        ? []
                        : [split.combined[0]];
            }


            return copy;

        } catch (_) {}


        return sel;
    };


    wrapped.__combineV2 = true;

    window.machineOeeProcessChangeSelectionsV1 =
        wrapped;

})();


/*
 * LOSS_GRID_KEYNAV_V1
 *
 * Mouse-free movement across the A1-A27 grid.
 *
 *   Enter / ArrowDown  next box down the column
 *   ArrowUp            previous box
 *   ArrowRight / Left  next / previous COLUMN
 *
 * The boxes are type=number, so the arrows would otherwise
 * drive the spinner and silently change a value. This runs in
 * the capture phase so it wins over that default and over the
 * existing spinner guard.
 *
 * Direction is measured from the rendered layout rather than
 * assumed, so a change to the grid CSS cannot silently invert it.
 */
(function () {

    if (window.__lossGridKeyNavV1) {
        return;
    }

    window.__lossGridKeyNavV1 = true;


    var SEL = ".oee-direct-loss-input-v3";


    function boxesV1() {

        return Array.prototype.slice.call(
            document.querySelectorAll(SEL)
        );
    }


    /*
     * Returns how many steps in DOM order move one column
     * across, and whether DOM order runs down the columns.
     */
    function layoutV1(all) {

        if (all.length < 2) {
            return { stride: 1, colMajor: true };
        }


        var a = all[0].getBoundingClientRect();
        var b = all[1].getBoundingClientRect();


        var colMajor = (b.top > a.top + 2);


        var sameFirst = 0;


        for (var i = 0; i < all.length; i++) {

            var r = all[i].getBoundingClientRect();


            if (colMajor) {

                if (Math.abs(r.left - a.left) < 2) {
                    sameFirst++;
                }

            } else {

                if (Math.abs(r.top - a.top) < 2) {
                    sameFirst++;
                }
            }
        }


        return {
            stride: Math.max(sameFirst, 1),
            colMajor: colMajor
        };
    }


    document.addEventListener(
        "keydown",
        function (ev) {

            var el = ev.target;


            if (
                !el
                || typeof el.matches !== "function"
                || !el.matches(SEL)
            ) {
                return;
            }


            var k = ev.key;


            if (
                k !== "Enter"
                && k !== "ArrowUp"
                && k !== "ArrowDown"
                && k !== "ArrowLeft"
                && k !== "ArrowRight"
            ) {
                return;
            }


            var all = boxesV1();
            var i = all.indexOf(el);


            if (i < 0) {
                return;
            }


            var info = layoutV1(all);


            var down  = info.colMajor ? 1 : info.stride;
            var right = info.colMajor ? info.stride : 1;


            var next = i;


            if (k === "Enter" || k === "ArrowDown") {
                next = i + down;

            } else if (k === "ArrowUp") {
                next = i - down;

            } else if (k === "ArrowRight") {
                next = i + right;

            } else if (k === "ArrowLeft") {
                next = i - right;
            }


            /*
             * Enter past the last box wraps to the first, so the
             * operator is never stranded at the end of the grid.
             */
            if (
                k === "Enter"
                && next >= all.length
            ) {
                next = 0;
            }


            ev.preventDefault();
            ev.stopPropagation();


            if (
                next < 0
                || next >= all.length
            ) {
                return;
            }


            var target = all[next];


            target.focus();


            try {
                target.select();
            } catch (_) {}
        },
        true
    );

})();


/*
 * OEE_ROUTE_VIS_V1
 *
 * The Process / Setup list showed every allotted process with
 * no indication of what the job card already carries, so an
 * existing step looked identical to a new one.
 *
 * The list is now split: the saved route first, in route order,
 * each step showing its position and state, with anything the
 * operator cannot run greyed out; then the processes that are
 * genuinely new to this job card.
 *
 * Decoration only. The payload is unchanged by this block.
 */
(function () {

    if (window.__oeeRouteVisV1) {
        return;
    }

    window.__oeeRouteVisV1 = true;


    var CSS_ID = "oee-route-vis-css-v1";


    if (!document.getElementById(CSS_ID)) {

        var st = document.createElement("style");
        st.id = CSS_ID;

        st.textContent = [

            ".pc-dd-group-v1 {",
            "  padding: 6px 12px 4px; font-size: 10px;",
            "  font-weight: 700; letter-spacing: .06em;",
            "  text-transform: uppercase; color: #64748b;",
            "  background: #f8fafc;",
            "  border-top: 1px solid #e2e8f0;",
            "  position: sticky; top: 0;",
            "}",

            ".pc-dd-group-v1:first-child { border-top: 0; }",

            ".pc-dd-item-v1.rv-locked-v1 {",
            "  opacity: .45; pointer-events: none;",
            "}",

            ".rv-pos-v1 {",
            "  display: inline-block; min-width: 20px;",
            "  font-size: 10px; font-weight: 700;",
            "  color: #94a3b8; text-align: right;",
            "  margin-right: 2px;",
            "}",

            ".rv-state-v1 {",
            "  margin-left: auto; font-size: 10px;",
            "  font-weight: 700; padding: 1px 6px;",
            "  border-radius: 8px; white-space: nowrap;",
            "}",

            ".rv-done-v1    { background:#f1f5f9; color:#64748b; }",
            ".rv-current-v1 { background:#dcfce7; color:#166534; }",
            ".rv-pending-v1 { background:#eff6ff; color:#1d4ed8; }",
            ".rv-sub-v1     { background:#fef3c7; color:#92400e; }"

        ].join("\n");

        document.head.appendChild(st);
    }


    var cacheV1 = {
        jc: "",
        data: null,
        loading: false
    };


    function jcNowV1() {

        var box =
            document.getElementById(
                "machine-oee-jc-input"
            );

        return String(
            (box && box.value) || ""
        ).trim();
    }


    function loadRouteV1(jc, done) {

        if (!jc) {
            return;
        }


        if (cacheV1.jc === jc && cacheV1.data) {
            done(cacheV1.data);
            return;
        }


        if (cacheV1.loading) {
            return;
        }


        cacheV1.loading = true;


        fetch(
            "/api/oee-machine/process-change-options"
            + "?job_card_no="
            + encodeURIComponent(jc),
            { credentials: "same-origin" }
        )
        .then(function (r) {
            return r.json();
        })
        .then(function (j) {

            cacheV1.loading = false;

            if (j && j.success) {

                cacheV1.jc = jc;
                cacheV1.data = j;

                /* step 2b will read this */
                window.__oeeRouteDataV1 = j;

                done(j);
            }
        })
        .catch(function () {
            cacheV1.loading = false;
        });
    }


    function stateChipV1(entry) {

        var span = document.createElement("span");
        span.className = "rv-state-v1";


        if (entry.is_subcontract) {
            span.className += " rv-sub-v1";
            span.textContent = "subcontract";

        } else if (entry.state === "completed") {
            span.className += " rv-done-v1";
            span.textContent = "done";

        } else if (entry.state === "available") {
            span.className += " rv-current-v1";
            span.textContent =
                "qty " + (entry.stage_qty || 0);

        } else if (entry.state === "current" && entry.is_wip) {
            span.className += " rv-current-v1";
            span.textContent = "current";

        } else if (entry.state === "current") {
            span.className += " rv-pending-v1";
            span.textContent = "open";

        } else {
            span.className += " rv-pending-v1";
            span.textContent = "pending";
        }


        return span;
    }


    function groupRowV1(text) {

        var div = document.createElement("div");
        div.className = "pc-dd-group-v1";
        div.textContent = text;

        return div;
    }


    function applyV1(list, data) {

        var items =
            Array.prototype.slice.call(
                list.querySelectorAll(".pc-dd-item-v1")
            );


        if (!items.length) {
            return;
        }


        var key =
            cacheV1.jc + "|" + items.length;


        if (list.getAttribute("data-rv-key") === key) {
            return;
        }


        var byName = {};

        (data.route || []).forEach(function (entry) {

            byName[
                String(entry.process_name || "")
                    .trim()
                    .toLowerCase()
            ] = entry;
        });


        var onRoute = [];
        var toAdd = [];


        items.forEach(function (item) {

            var name =
                String(
                    item.getAttribute("data-name") || ""
                ).trim().toLowerCase();


            var entry = byName[name];


            if (entry) {
                onRoute.push({ el: item, entry: entry });
            } else {
                toAdd.push(item);
            }
        });


        onRoute.sort(function (a, b) {
            return (
                (a.entry.position || 0)
                - (b.entry.position || 0)
            );
        });


        /* annotate the route entries */
        onRoute.forEach(function (row) {

            var item = row.el;
            var entry = row.entry;


            if (!item.querySelector(".rv-pos-v1")) {

                var pos = document.createElement("span");
                pos.className = "rv-pos-v1";
                pos.textContent = String(entry.position);


                var cb =
                    item.querySelector(".pc-dd-cb-v1");


                if (cb && cb.nextSibling) {
                    item.insertBefore(pos, cb.nextSibling);
                } else {
                    item.appendChild(pos);
                }
            }


            if (!item.querySelector(".rv-state-v1")) {
                item.appendChild(stateChipV1(entry));
            }


            if (!entry.selectable) {

                item.classList.add("rv-locked-v1");

                item.title =
                    entry.is_subcontract
                        ? "Subcontract step"
                        : (
                            entry.state === "completed"
                                ? "Already completed"
                                : "Not allotted to you"
                        );
            }
        });


        /* rebuild the list in two labelled groups */
        var frag = document.createDocumentFragment();


        if (onRoute.length) {

            frag.appendChild(
                groupRowV1("On this job card")
            );

            onRoute.forEach(function (row) {
                frag.appendChild(row.el);
            });
        }


        if (toAdd.length) {

            frag.appendChild(
                groupRowV1("Add to route")
            );

            toAdd.forEach(function (item) {
                frag.appendChild(item);
            });
        }


        Array.prototype.slice.call(
            list.querySelectorAll(".pc-dd-group-v1")
        ).forEach(function (old) {
            old.remove();
        });


        list.appendChild(frag);


        list.setAttribute("data-rv-key", key);
    }


    function decorateV1() {

        var list =
            document.querySelector(
                "#machine-oee-process-change-v1"
                + " .pc-dd-list-v1"
            );


        if (!list) {
            return;
        }


        var jc = jcNowV1();


        if (!jc) {
            return;
        }


        if (cacheV1.jc === jc && cacheV1.data) {
            applyV1(list, cacheV1.data);
            return;
        }


        loadRouteV1(jc, function (data) {
            applyV1(list, data);
        });
    }


    var pending = null;


    function scheduleV1() {

        if (pending) {
            return;
        }

        pending = setTimeout(
            function () {
                pending = null;
                try {
                    decorateV1();
                } catch (_) {}
            },
            150
        );
    }


    try {

        new MutationObserver(scheduleV1)
            .observe(
                document.body,
                { childList: true, subtree: true }
            );

    } catch (_) {}


    [300, 800, 1600, 2600].forEach(
        function (ms) {
            setTimeout(scheduleV1, ms);
        }
    );

})();


/*
 * OEE_WIP_PRESELECT_V1
 *
 * The box opens already holding the job card's current process,
 * so the common case needs no selection at all:
 *
 *   run it        touch nothing, press Start
 *   combine       tick further steps
 *   change        remove the chip, tick another
 *
 * Selection goes through the component's own click handler
 * rather than its internal array, so its state stays the single
 * source of truth and the Start payload is unaffected.
 */
(function () {

    if (window.__oeeWipPreselectV1) {
        return;
    }

    window.__oeeWipPreselectV1 = true;


    var doneFor = "";
    var tries = 0;
    var userTouched = false;


    /*
     * OEE_WIP_PRESELECT_V2
     *
     * A trusted click anywhere in the control means the
     * operator has taken over, so the pre-select stops for this
     * job card and never fights a deliberate removal.
     */
    document.addEventListener(
        "click",
        function (ev) {

            if (!ev.isTrusted) {
                return;
            }


            var t = ev.target;


            if (
                t
                && typeof t.closest === "function"
                && t.closest("#machine-oee-process-change-v1")
            ) {
                userTouched = true;
            }
        },
        true
    );


    function hostV1() {
        return document.getElementById(
            "machine-oee-process-select-v2"
        );
    }


    function hintV1(show, text) {

        var host = hostV1();

        if (!host || !host.parentElement) {
            return;
        }


        var el =
            document.getElementById(
                "machine-oee-proc-hint-v1"
            );


        if (!show) {
            if (el) { el.style.display = "none"; }
            return;
        }


        if (!el) {
            el = document.createElement("div");
            el.id = "machine-oee-proc-hint-v1";
            el.style.cssText =
                "margin-top:6px;font-size:11px;"
                + "color:#2563eb;font-weight:600;";
            host.parentElement.appendChild(el);
        }


        el.style.display = "";
        el.textContent = text;
    }


    function runV1() {

        var data = window.__oeeRouteDataV1;

        if (!data || !data.current_process) {
            return;
        }


        var host = hostV1();

        if (!host) {
            return;
        }


        /* a live run shows static text, nothing to preselect */
        if (!host.querySelector(".pc-select-box-v1")) {
            return;
        }


        var jc = data.job_card_no || "";


        /* operator already chose something: leave it alone */
        if (host.querySelector(".pc-tag-v1")) {

            hintV1(
                true,
                "Tick more steps to combine them into one setup."
            );

            doneFor = jc;
            return;
        }


        if (doneFor !== jc) {
            doneFor = jc;
            tries = 0;
            userTouched = false;
        }


        /*
         * The component rebuilds its option list once the
         * fetch returns, wiping any selection made before
         * that. The pre-select is therefore re-asserted, and
         * capped so it can never loop against the page.
         */
        if (userTouched || window.__oeeBatchPickedV1 || tries >= 6) {
            return;
        }


        var want =
            String(data.current_process)
                .trim()
                .toLowerCase();


        var items =
            Array.prototype.slice.call(
                document.querySelectorAll(
                    "#machine-oee-process-change-v1"
                    + " .pc-dd-item-v1"
                )
            );


        var target = null;


        for (var i = 0; i < items.length; i++) {

            var name =
                String(
                    items[i].getAttribute("data-name") || ""
                ).trim().toLowerCase();


            if (name === want) {
                target = items[i];
                break;
            }
        }


        if (!target) {
            return;
        }


        if (target.classList.contains("rv-locked-v1")) {

            hintV1(
                true,
                "Current process "
                + data.current_process
                + " is not available to you. Pick another."
            );

            doneFor = jc;
            return;
        }


        doneFor = jc;
        tries++;

        target.click();


        hintV1(
            true,
            "Current process pre-selected. Tick more to "
            + "combine, or remove it to change."
        );
    }


    var pending = null;


    function scheduleV1() {

        if (pending) {
            return;
        }

        pending = setTimeout(
            function () {
                pending = null;
                try {
                    runV1();
                } catch (_) {}
            },
            200
        );
    }


    try {

        new MutationObserver(scheduleV1)
            .observe(
                document.body,
                { childList: true, subtree: true }
            );

    } catch (_) {}


    [400, 1000, 2000, 3200].forEach(
        function (ms) {
            setTimeout(scheduleV1, ms);
        }
    );

})();


/*
 * OEE_STAGE_TILE_HIDE_V1
 *
 * The Select Process / Qty tile duplicated the new row and was
 * the last tile the Process Master redirect was bound to, so
 * hiding it removes both the duplicate and the redirect's only
 * remaining trigger.
 *
 * Hidden, not removed: the select keeps its value for anything
 * that still reads it when the Start payload is built.
 */
(function () {

    if (window.__oeeStageTileHideV1) {
        return;
    }

    window.__oeeStageTileHideV1 = true;


    function hideV1() {

        var sel =
            document.getElementById(
                "machine-oee-stage-select-v1"
            );


        if (!sel) {
            return;
        }


        var tile =
            (
                typeof sel.closest === "function"
                    ? sel.closest(".jc-info-v1")
                    : null
            )
            || sel.parentElement;


        if (!tile) {
            return;
        }


        if (tile.style.display !== "none") {
            tile.style.display = "none";
            tile.setAttribute("data-stage-hid-v1", "1");
        }
    }


    var pending = null;


    function scheduleV1() {

        if (pending) {
            return;
        }

        pending = setTimeout(
            function () {
                pending = null;
                try {
                    hideV1();
                } catch (_) {}
            },
            120
        );
    }


    try {

        new MutationObserver(scheduleV1)
            .observe(
                document.body,
                { childList: true, subtree: true }
            );

    } catch (_) {}


    [0, 300, 900, 1800].forEach(
        function (ms) {
            setTimeout(scheduleV1, ms);
        }
    );

})();


/*
 * OEE_RUN_SELECTED_STAGE_V1
 *
 * Returns the route stage the operator has actually selected
 * to run, when that stage already holds pieces.
 *
 * Selecting such a stage means "run what is waiting here". It
 * is NOT a route change, so it must travel as process_name.
 * Sent as change_current the server tried to rename a future
 * route row and refused with "Quantity activity already
 * exists at ...".
 *
 * Chips are read from the DOM so this cannot recurse through
 * the selections getter it helps build.
 */
window.machineOeeSelectedRunProcessV1 = function () {

    try {

        var data = window.__oeeRouteDataV1;

        if (!data || !data.route) {
            return "";
        }


        var tags =
            Array.prototype.slice.call(
                document.querySelectorAll(
                    "#machine-oee-process-change-v1 .pc-tag-v1"
                )
            );


        if (!tags.length) {
            return "";
        }


        var names = tags.map(function (t) {

            var txt =
                (
                    t.firstChild
                    && t.firstChild.nodeValue
                )
                    ? t.firstChild.nodeValue
                    : t.textContent;

            return String(txt || "")
                .replace(/[\u00d7x]\s*$/i, "")
                .trim();
        });


        var picked = [];


        names.forEach(function (name) {

            var key = name.toLowerCase();


            data.route.forEach(function (r) {

                if (
                    String(r.process_name || "")
                        .trim()
                        .toLowerCase() === key
                ) {
                    picked.push(r);
                }
            });
        });


        if (!picked.length) {
            return "";
        }


        picked.sort(function (a, b) {
            return (a.position || 0) - (b.position || 0);
        });


        var first = picked[0];


        /*
         * Only claim the stage when it genuinely holds pieces.
         * An empty stage is a real route change and must keep
         * going through the promotion path.
         */
        if (Number(first.stage_qty || 0) > 0) {
            return String(first.process_name || "").trim();
        }


        return "";

    } catch (_) {
        return "";
    }
};


/*
 * OEE_BATCH_RADIO_V1
 *
 * One radio per runnable batch on this job card: a process and
 * the quantity waiting at it, plus a combined option for a
 * setup that spans consecutive steps.
 *
 * 0000117100 reads as:
 *     CNC Machining 1st Side                 200
 *     CNC Machining 2nd Side                  50
 *     CNC 1st Side + CNC 2nd Side            200
 *
 * The radio drives the existing Process / Setup dropdown by
 * clicking its items, so the Start payload, the combine rules
 * and the route validation are all unchanged. The radio is a
 * faster way to express the same selection, not a second one.
 */
(function () {

    if (window.__oeeBatchRadioV1) {
        return;
    }

    window.__oeeBatchRadioV1 = true;


    var CSS_ID = "oee-batch-radio-css-v1";


    if (!document.getElementById(CSS_ID)) {

        var st = document.createElement("style");
        st.id = CSS_ID;

        st.textContent = [
            "#machine-oee-batch-v1 {",
            "  margin-top: 12px; border: 1px solid #e2e8f0;",
            "  border-radius: 8px; background: #fff;",
            "  overflow: hidden;",
            "}",

            "#machine-oee-batch-v1 .bh-v1 {",
            "  padding: 7px 12px; font-size: 10px;",
            "  font-weight: 700; letter-spacing: .06em;",
            "  text-transform: uppercase; color: #64748b;",
            "  background: #f8fafc;",
            "  border-bottom: 1px solid #e2e8f0;",
            "}",

            "#machine-oee-batch-v1 label {",
            "  display: flex; align-items: center; gap: 10px;",
            "  padding: 9px 12px; font-size: 13px;",
            "  cursor: pointer; border-bottom: 1px solid #f1f5f9;",
            "}",

            "#machine-oee-batch-v1 label:last-child {",
            "  border-bottom: 0;",
            "}",

            "#machine-oee-batch-v1 label:hover {",
            "  background: #f8fafc;",
            "}",

            "#machine-oee-batch-v1 .bq-v1 {",
            "  margin-left: auto; font-weight: 700;",
            "  font-size: 12px; color: #0f172a;",
            "  background: #eff6ff; border-radius: 10px;",
            "  padding: 2px 10px; white-space: nowrap;",
            "}",

            "#machine-oee-batch-v1 .bc-v1 {",
            "  font-size: 10px; font-weight: 700; color: #4338ca;",
            "  background: #e0e7ff; border-radius: 8px;",
            "  padding: 1px 6px;",
            "}"
        ].join("\n");

        document.head.appendChild(st);
    }


    function escV1(s) {
        var d = document.createElement("div");
        d.appendChild(document.createTextNode(s || ""));
        return d.innerHTML;
    }


    function itemByNameV1(name) {

        var key = String(name || "").trim().toLowerCase();

        var items =
            document.querySelectorAll(
                "#machine-oee-process-change-v1 .pc-dd-item-v1"
            );


        for (var i = 0; i < items.length; i++) {

            var n =
                String(
                    items[i].getAttribute("data-name") || ""
                ).trim().toLowerCase();

            if (n === key) {
                return items[i];
            }
        }


        return null;
    }


    function clearChipsV1() {

        var xs =
            document.querySelectorAll(
                "#machine-oee-process-change-v1 .pc-tag-x-v1"
            );

        for (var i = xs.length - 1; i >= 0; i--) {
            xs[i].click();
        }
    }


    function applyBatchV1(names) {

        window.__oeeBatchPickedV1 = true;

        clearChipsV1();

        names.forEach(function (n) {

            var item = itemByNameV1(n);

            if (
                item
                && !item.classList.contains("rv-locked-v1")
            ) {
                item.click();
            }
        });
    }


    /*
     * A batch is a runnable stage holding pieces. A combined
     * batch extends it over the consecutive steps the operator
     * is allotted. Quantity always comes from the STARTING
     * stage, because that is where the pieces are drawn from.
     */
    function buildBatchesV1(data) {

        var route =
            (data.route || []).slice().sort(
                function (a, b) {
                    return (a.position || 0) - (b.position || 0);
                }
            );


        var out = [];


        route.forEach(function (r, i) {

            var qty = Number(r.stage_qty || 0);


            if (!r.selectable || qty <= 0) {
                return;
            }


            out.push({
                label: r.process_name,
                names: [r.process_name],
                qty: qty,
                combined: false
            });


            // OEE_BATCH_STANDALONE_ONLY_V1
            // Do not generate unapproved combined setup choices.
            // Standalone process batches remain available.
        });


        return out;
    }


    function renderV1() {

        var row = document.querySelector(".jcrow-v2");
        var data = window.__oeeRouteDataV1;


        if (!row || !data) {
            return;
        }


        var host =
            document.getElementById(
                "machine-oee-process-select-v2"
            );


        var panel =
            document.getElementById("machine-oee-batch-v1");


        /* a run is active: no batch to choose */
        if (!host || !host.querySelector(".pc-select-box-v1")) {
            if (panel) { panel.remove(); }
            return;
        }


        var batches = buildBatchesV1(data);


        if (!batches.length) {
            if (panel) { panel.remove(); }
            return;
        }


        var sig =
            (data.job_card_no || "")
            + "|"
            + batches.map(function (b) {
                return b.label + ":" + b.qty;
            }).join(";");


        if (panel && panel.getAttribute("data-sig") === sig) {
            return;
        }


        if (!panel) {
            panel = document.createElement("div");
            panel.id = "machine-oee-batch-v1";
            row.parentNode.insertBefore(
                panel,
                row.nextSibling
            );
        }


        var html =
            '<div class="bh-v1">Select batch to run</div>';


        batches.forEach(function (b, i) {

            html +=
                '<label>'
                + '<input type="radio" name="oee-batch-v1"'
                + ' value="' + i + '">'
                + '<span>' + escV1(b.label) + '</span>'
                + (
                    b.combined
                        ? '<span class="bc-v1">combined</span>'
                        : ''
                )
                + '<span class="bq-v1">'
                + b.qty
                + ' pcs</span>'
                + '</label>';
        });


        html += '<div style="padding:10px 12px;border-top:1px solid #e2e8f0;"><button type="button" id="oee-autofill-btn-v1" style="width:100%;padding:9px;border:1px solid #2563eb;background:#2563eb;color:#fff;border-radius:7px;font-size:13px;font-weight:600;cursor:pointer;">Auto-fill previous stages (excl. 1st Side)</button></div>';
        panel.innerHTML = html;
        panel.setAttribute("data-sig", sig);

        (function(){var _afb=panel.querySelector("#oee-autofill-btn-v1");if(!_afb){return;}var _lbl="Auto-fill previous stages (excl. 1st Side)";_afb.addEventListener("click",function(){var jc=String(data.job_card_no||"").trim();var item=String(data.item_name||"").trim();var tgt="";var _tgs=document.querySelectorAll("#machine-oee-process-change-v1 .pc-tag-v1");if(_tgs.length){var _tg=_tgs[_tgs.length-1];var _tx=(_tg.firstChild&&_tg.firstChild.nodeValue)?_tg.firstChild.nodeValue:_tg.textContent;tgt=String(_tx||"").replace(/[\u00d7x]\s*$/i,"").trim();}if(!tgt){tgt=String((window.machineOeeSelectedRunProcessV1?window.machineOeeSelectedRunProcessV1():"")||"").trim();}var mid=new URLSearchParams(location.search).get("machine_id")||"";if(!jc||!tgt){alert("Select the process you want to run first.");return;}_afb.disabled=true;_afb.textContent="Working...";fetch("/api/oee-machine/auto-advance-previous",{method:"POST",headers:{"Content-Type":"application/json"},credentials:"same-origin",body:JSON.stringify({job_card_no:jc,item_name:item,target_process:tgt,machine_id:mid})}).then(function(r){return r.json();}).then(function(d){if(d&&d.success){try{cacheV1.jc=null;cacheV1.data=null;}catch(e){}Promise.resolve(window.machineOeeFetchJcV1?window.machineOeeFetchJcV1():null).then(function(){if(window.ERP&&ERP.toast){ERP.toast("Auto-filled "+((d.filled||[]).join(", ")||"previous stages")+". Starting "+tgt+"...","success");}setTimeout(function(){if(window.machineOeeStartRunV1){window.machineOeeStartRunV1();}},200);}).catch(function(){location.reload();});}else{_afb.disabled=false;_afb.textContent=_lbl;alert("Auto-fill failed: "+((d&&d.error)||"error"));}}).catch(function(){_afb.disabled=false;_afb.textContent=_lbl;alert("Auto-fill request failed.");});});})();


        panel.__batches = batches;


        panel.addEventListener("change", function (ev) {

            var t = ev.target;

            if (!t || t.name !== "oee-batch-v1") {
                return;
            }


            var b = panel.__batches[Number(t.value)];

            if (!b) {
                return;
            }


            window.__oeeBatchQtyV1 = b.qty;

            applyBatchV1(b.names);
        });


        /*
         * Default to the batch at the job card's current
         * process, which is what the chip already pre-selected.
         */
        var want =
            String(data.current_process || "")
                .trim()
                .toLowerCase();


        for (var k = 0; k < batches.length; k++) {

            if (
                !batches[k].combined
                && batches[k].names[0].trim().toLowerCase()
                    === want
            ) {
                panel.querySelectorAll(
                    'input[name="oee-batch-v1"]'
                )[k].checked = true;

                window.__oeeBatchQtyV1 = batches[k].qty;
                break;
            }
        }
    }


    var pending = null;


    function scheduleV1() {

        if (pending) {
            return;
        }

        pending = setTimeout(
            function () {
                pending = null;
                try {
                    renderV1();
                } catch (_) {}
            },
            200
        );
    }


    try {

        new MutationObserver(scheduleV1)
            .observe(
                document.body,
                { childList: true, subtree: true }
            );

    } catch (_) {}


    [400, 1000, 2000, 3200].forEach(
        function (ms) {
            setTimeout(scheduleV1, ms);
        }
    );

})();


/*
 * OEE_BATCH_QTY_PREFILL_V1
 *
 * The batch the operator picked already states how many pieces
 * are waiting, so OK Qty opens with that number rather than 0,
 * and cannot be pushed above it.
 *
 * Filled once per run. After that the field is the operator's:
 * a partial entry is typed over the default, which is the
 * normal case, so this must never keep resetting it.
 */
(function () {

    if (window.__oeeBatchQtyPrefillV1) {
        return;
    }

    window.__oeeBatchQtyPrefillV1 = true;


    var filledFor = "";


    function runIdV1() {

        try {

            var r =
                (
                    typeof machineOeeActiveRunV1 !== "undefined"
                    && machineOeeActiveRunV1
                )
                ||
                (
                    typeof machineOeePendingRunV1 !== "undefined"
                    && machineOeePendingRunV1
                )
                || null;


            return String(
                (r && (r.run_id || r.id)) || ""
            );

        } catch (_) {
            return "";
        }
    }


    function fieldV1() {
        return document.getElementById(
            "machine-oee-ok-qty-v1"
        );
    }


    function clampV1(el, cap) {

        var v = Number(
            String(el.value || "").trim()
        );

        if (!Number.isFinite(v)) {
            return;
        }

        if (v > cap) {
            el.value = String(cap);
        }
    }


    function runV1() {

        var cap = Number(window.__oeeBatchQtyV1 || 0);

        if (!(cap > 0)) {
            return;
        }


        var el = fieldV1();

        if (!el) {
            return;
        }


        var rid = runIdV1();

        if (!rid) {
            return;
        }


        if (filledFor === rid) {
            return;
        }


        filledFor = rid;


        el.setAttribute("max", String(cap));


        var current = Number(
            String(el.value || "").trim()
        );


        /*
         * Only seed an empty or zero field. A value already
         * there belongs to the operator or to a reload.
         */
        if (!Number.isFinite(current) || current <= 0) {

            el.value = String(cap);

            el.dispatchEvent(
                new Event("input", { bubbles: true })
            );

            el.dispatchEvent(
                new Event("change", { bubbles: true })
            );
        }


        if (!el.__capWiredV1) {

            el.__capWiredV1 = true;

            el.addEventListener("input", function () {
                clampV1(el, Number(
                    el.getAttribute("max") || cap
                ));
            });

            el.addEventListener("blur", function () {
                clampV1(el, Number(
                    el.getAttribute("max") || cap
                ));
            });
        }
    }


    var pending = null;


    function scheduleV1() {

        if (pending) {
            return;
        }

        pending = setTimeout(
            function () {
                pending = null;
                try {
                    runV1();
                } catch (_) {}
            },
            200
        );
    }


    try {

        new MutationObserver(scheduleV1)
            .observe(
                document.body,
                { childList: true, subtree: true }
            );

    } catch (_) {}


    [300, 900, 1800, 3000].forEach(
        function (ms) {
            setTimeout(scheduleV1, ms);
        }
    );

})();


/*
 * OEE_EXTERNAL_JC_UI_V1
 *
 * When the normal fetch finds no job card, fall back to the
 * uploaded outside-job-card sheet and render a card of its
 * own: item, size, quantity and a plain process picker, since
 * an outside job card has no route to show.
 *
 * Start posts to the external endpoint, then reloads so the
 * page picks the run up through its normal pending-run path
 * rather than this block reimplementing the running UI.
 */
(function () {

    if (window.__oeeExternalJcUiV1) {
        return;
    }

    window.__oeeExternalJcUiV1 = true;


    var CSS_ID = "oee-ext-jc-css-v1";


    if (!document.getElementById(CSS_ID)) {

        var st = document.createElement("style");
        st.id = CSS_ID;

        st.textContent = [
            "#oee-ext-jc-v1 {",
            "  border: 1px solid #e2e8f0; background: #fff;",
            "  border-radius: 10px; padding: 14px 16px;",
            "}",

            "#oee-ext-jc-v1 .xh-v1 {",
            "  display: flex; align-items: center; gap: 8px;",
            "  font-weight: 700; font-size: 13px;",
            "  color: #92400e; margin-bottom: 10px;",
            "}",

            "#oee-ext-jc-v1 .xchip-v1 {",
            "  font-size: 10px; letter-spacing: .05em;",
            "  text-transform: uppercase; background: #fde68a;",
            "  color: #78350f; border-radius: 8px;",
            "  padding: 2px 8px;",
            "}",

            "#oee-ext-jc-v1 .xgrid-v1 {",
            "  display: grid;",
            "  grid-template-columns: 2fr 1.2fr 0.6fr;",
            "  gap: 12px; align-items: end;",
            "}",

            "#oee-ext-jc-v1 label {",
            "  display: block; font-size: 11px;",
            "  font-weight: 600; color: #78350f;",
            "  margin-bottom: 4px;",
            "}",

            "#oee-ext-jc-v1 .xval-v1 {",
            "  background: #fff; border: 1px solid #fde68a;",
            "  border-radius: 6px; padding: 8px 10px;",
            "  font-size: 13px; min-height: 36px;",
            "  display: flex; align-items: center;",
            "  overflow: hidden; white-space: nowrap;",
            "  text-overflow: ellipsis;",
            "}",

            "#oee-ext-jc-v1 select {",
            "  width: 100%; padding: 8px 10px; font-size: 13px;",
            "  border: 1px solid #cbd5e1; border-radius: 6px;",
            "  background: #fff; min-height: 36px;",
            "}",

            "#oee-ext-jc-v1 .xact-v1 {",
            "  display: flex; justify-content: flex-end;",
            "  margin-top: 12px; gap: 10px;",
            "  align-items: center;",
            "}",

            "#oee-ext-jc-v1 button {",
            "  padding: 9px 18px; border: 0; border-radius: 8px;",
            "  background: #1e3a5f; color: #fff;",
            "  font-weight: 700; font-size: 13px;",
            "  cursor: pointer;",
            "}",

            "#oee-ext-jc-v1 button:disabled { opacity:.5; }",

            "#oee-ext-jc-v1 .xerr-v1 {",
            "  color: #b91c1c; font-size: 12px;",
            "  font-weight: 600;",
            "}"
        ].join("\n");

        document.head.appendChild(st);
    }


    function escV1(s) {
        var d = document.createElement("div");
        d.appendChild(document.createTextNode(s == null ? "" : s));
        return d.innerHTML;
    }


    function jcNowV1() {
        var b = document.getElementById("machine-oee-jc-input");
        return String((b && b.value) || "").trim();
    }


    function normalFoundV1() {

        try {

            return !!(
                typeof machineOeeCurrentFetchedJcV1 !== "undefined"
                && machineOeeCurrentFetchedJcV1
            );

        } catch (_) {
            return false;
        }
    }


    /*
     * OEE_EXTERNAL_JC_UI_V3
     *
     * The process is chosen in the page's own Process / Setup
     * control, not in a plain select of my own, so an outside
     * job card looks and behaves like any other. The card
     * itself carries only what the sheet knows.
     *
     * The MES-not-found flow repurposes the JC box as an item
     * code field, so the box is put back as part of the render.
     */
    /*
     * OEE_EXTERNAL_JC_UI_V4
     *
     * The operator should not be able to tell an outside job
     * card from a normal one. No banner, no warning colour,
     * same Process / Setup control, same Start.
     *
     * The card must contain #machine-oee-process-change-v1,
     * because that is the element the process loader renders
     * into and the row then moves into the Process / Setup
     * column. Leaving it out was why nothing was selectable.
     */
    function renderV1(card, options) {

        var host =
            document.getElementById(
                "machine-oee-jc-result-v1"
            );


        if (!host) {
            return;
        }


        /*
         * OEE_EXT_RENDER_ONCE_V1
         *
         * Three paths can ask for this card: the pre-check,
         * the not-found takeover and the timed bursts. Each
         * redraw also reloaded the process list, which is why
         * one fetch produced seven identical requests.
         */
        if (
            document.getElementById("oee-ext-jc-v1")
            && window.__oeeExternalCardV1
            && String(
                window.__oeeExternalCardV1.job_card_no || ""
            ) === String(card.job_card_no || "")
        ) {
            return;
        }


        var ctx = window.NMTG_MACHINE_OEE_CONTEXT || {};


        host.style.display = "";


        host.innerHTML =
            '<div id="oee-ext-jc-v1">'
            + '<div id="machine-oee-process-change-v1"></div>'
            + '<div class="xact-v1">'
            +   '<span class="xerr-v1" id="oee-ext-err-v1"></span>'
            +   '<button id="oee-ext-start-v1">Start on '
            +     escV1(ctx.machine_no || "machine")
            +   '</button>'
            + '</div>'
            + '</div>';


        /* the MES-not-found flow repurposes the JC box */
        var box =
            document.getElementById("machine-oee-jc-input");


        if (box) {

            box.placeholder = "Scan or enter JC";

            if (!String(box.value || "").trim()) {
                box.value = card.job_card_no;
            }
        }


        var cell =
            document.getElementById(
                "machine-oee-jc-item-v2"
            );


        if (cell) {
            cell.textContent = card.item_name || "\u2014";
        }


        window.__oeeExternalCardV1 = card;


        /*
         * OEE_EXT_SEED_FETCHED_V1
         *
         * The row sync reads the page's own "currently fetched
         * job card" and writes a dash when there is none. For
         * an outside job card there never is, so it wrote a
         * dash, the hold block wrote the name back, and each
         * write woke the other: the visible flicker.
         *
         * Seeding that variable gives both the same answer, so
         * neither has anything left to correct.
         */
        try {

            machineOeeCurrentFetchedJcV1 = {
                job_card_no: card.job_card_no,
                item_name: card.item_name,
                is_external: true
            };

        } catch (_) {}


        try {

            if (
                typeof machineOeeLoadProcessChangeV1
                === "function"
                && window.__extProcLoadedForV1
                    !== String(card.job_card_no || "")
            ) {
                window.__extProcLoadedForV1 =
                    String(card.job_card_no || "");

                machineOeeLoadProcessChangeV1(
                    card.job_card_no,
                    "current"
                );
            }

        } catch (_) {}


        document.getElementById("oee-ext-start-v1")
            .addEventListener("click", function () {

                var btn = this;

                var err =
                    document.getElementById("oee-ext-err-v1");


                var tags =
                    document.querySelectorAll(
                        "#machine-oee-process-change-v1"
                        + " .pc-tag-v1"
                    );


                var proc = "";


                if (tags.length) {

                    var t = tags[0];

                    proc = String(
                        (
                            t.firstChild
                            && t.firstChild.nodeValue
                        )
                        || t.textContent
                        || ""
                    ).replace(/[\u00d7x]\s*$/i, "").trim();
                }


                if (!proc) {
                    err.textContent =
                        "Select a process first.";
                    return;
                }


                var shift =
                    document.getElementById(
                        "machine-oee-shift-v1"
                    );


                var shiftName =
                    String((shift && shift.value) || "").trim();


                if (!shiftName) {
                    err.textContent = "Select the shift first.";
                    return;
                }


                err.textContent = "";
                btn.disabled = true;
                btn.textContent = "Starting...";


                fetch(
                    "/api/oee-machine/external-jc/start-run",
                    {
                        method: "POST",
                        headers: {
                            "Content-Type": "application/json"
                        },
                        body: JSON.stringify({
                            machine_id: ctx.machine_id,
                            job_card_no: card.job_card_no,
                            process_name: proc,
                            shift_name: shiftName,
                            entry_date: String(document.getElementById('oee-ui-date-v58')?.value || '').trim(),
                            operator_master_id:
                                (
                                    typeof
                                    machineOeeActualOperatorIdV1
                                    === "function"
                                )
                                    ? machineOeeActualOperatorIdV1()
                                    : null
                        })
                    }
                )
                .then(function (r) { return r.json(); })
                .then(function (j) {

                    if (!j.success) {
                        btn.disabled = false;
                        btn.textContent =
                            "Start on "
                            + (ctx.machine_no || "machine");
                        err.textContent =
                            j.error || "Could not start.";
                        return;
                    }

                    try {
                        sessionStorage.setItem(
                            "nmtg_oee_start_date_once_v1",
                            JSON.stringify({
                                machine_id: String(
                                    (window.NMTG_MACHINE_OEE_CONTEXT || {}).machine_id || ""
                                ),
                                entry_date: String(
                                    document.getElementById("oee-ui-date-v58")?.value || ""
                                ).trim(),
                                shift_name: shiftName
                            })
                        );
                    } catch (_) {}
                    window.location.reload();
                })
                .catch(function (e) {
                    btn.disabled = false;
                    btn.textContent =
                        "Start on "
                        + (ctx.machine_no || "machine");
                    err.textContent = e.message;
                });
            });
    }

    window.__extRenderV1 = renderV1;


    var lastTried = "";


    function tryExternalV1() {

        var jc = jcNowV1();


        if (!jc || normalFoundV1()) {
            return;
        }


        /* a run is active: nothing to fetch */
        if (document.querySelector(".oee-ui-jc-details-v58")) {
            return;
        }


        if (lastTried === jc) {
            return;
        }


        lastTried = jc;


        fetch(
            "/api/oee-machine/external-jc/lookup?job_card_no="
            + encodeURIComponent(jc)
        )
        .then(function (r) { return r.json(); })
        .then(function (j) {

            if (!j || !j.success || !j.card) {
                return;
            }


            /* OEE_EXT_SINGLE_OPTIONS_V1
               the renderer loads the process list itself,
               once per job card */
            renderV1(j.card, []);
        })
        .catch(function () {});
    }


    document.addEventListener(
        "click",
        function (ev) {

            var t = ev.target;

            if (
                t
                && t.closest
                && t.closest("#machine-oee-fetch-btn")
            ) {
                lastTried = "";
                [700, 1400, 2200].forEach(function (ms) {
                    setTimeout(tryExternalV1, ms);
                });
            }
        },
        true
    );


    document.addEventListener(
        "keydown",
        function (ev) {

            if (ev.key !== "Enter") {
                return;
            }

            var t = ev.target;

            if (t && t.id === "machine-oee-jc-input") {
                lastTried = "";
                [700, 1400, 2200].forEach(function (ms) {
                    setTimeout(tryExternalV1, ms);
                });
            }
        },
        true
    );

})();


/*
 * OEE_EXTERNAL_JC_UI_V2
 *
 * The page already has a "not found in MES" state that asks
 * for an item code from the physical copy. It renders after
 * the fetch resolves, so the V1 panel was being drawn and then
 * immediately overwritten.
 *
 * This watches for that state instead of racing it: when the
 * job card turns out to be on the uploaded sheet, the panel is
 * replaced. When it is not on the sheet, the page's own
 * item-code flow is left exactly as it is.
 */
(function () {

    if (window.__oeeExternalJcUiV2) {
        return;
    }

    window.__oeeExternalJcUiV2 = true;


    var busy = false;
    var doneFor = "";


    function hostV2() {
        return document.getElementById(
            "machine-oee-jc-result-v1"
        );
    }


    function notFoundJcV2() {

        var host = hostV2();

        if (!host) {
            return "";
        }


        /* already ours */
        if (document.getElementById("oee-ext-jc-v1")) {
            return "";
        }


        /*
         * OEE_EXTERNAL_JC_DETECT_V2
         *
         * The page words this state more than one way, and the
         * shorter wording carries no job card number, so the
         * number is taken from what was actually fetched.
         */
        var text = String(host.textContent || "");


        var isNotFound = (
            text.indexOf("not in MES") >= 0
            || text.indexOf("not found in MES") >= 0
            || text.indexOf("Enter item code") >= 0
        );


        if (!isNotFound) {
            return "";
        }


        var m = text.match(
            /Job\s*Card\s+([A-Za-z0-9\-\/_]+)\s+not/i
        );


        if (m) {
            return m[1];
        }


        if (window.__extJcCandidateV1) {
            return String(window.__extJcCandidateV1).trim();
        }


        var box =
            document.getElementById("machine-oee-jc-input");


        return String((box && box.value) || "").trim();
    }


    function runV2() {

        if (busy) {
            return;
        }


        var jc = notFoundJcV2();


        if (!jc || doneFor === jc) {
            return;
        }


        busy = true;


        fetch(
            "/api/oee-machine/external-jc/lookup?job_card_no="
            + encodeURIComponent(jc)
        )
        .then(function (r) { return r.json(); })
        .then(function (j) {

            if (!j || !j.success || !j.card) {
                /* genuinely unknown: leave the page's own flow */
                doneFor = jc;
                busy = false;
                return;
            }


            /* OEE_EXT_SINGLE_OPTIONS_V1 */
            doneFor = jc;
            busy = false;

            if (typeof window.__extRenderV1 === "function") {
                window.__extRenderV1(j.card, []);
            }
        })
        .catch(function () {
            busy = false;
        });
    }


    var pending = null;


    function scheduleV2() {

        if (pending) {
            return;
        }

        pending = setTimeout(
            function () {
                pending = null;
                try {
                    runV2();
                } catch (_) {}
            },
            180
        );
    }


    try {

        new MutationObserver(scheduleV2)
            .observe(
                document.body,
                { childList: true, subtree: true }
            );

    } catch (_) {}


    /* a new fetch means a new chance */
    document.addEventListener(
        "click",
        function (ev) {
            var t = ev.target;
            if (
                t
                && t.closest
                && t.closest("#machine-oee-fetch-btn")
            ) {
                doneFor = "";

                var jcBox =
                    document.getElementById(
                        "machine-oee-jc-input"
                    );

                var jcNow =
                    String(
                        (jcBox && jcBox.value) || ""
                    ).trim();

                if (jcNow) {
                    window.__extJcCandidateV1 = jcNow;
                }
            }
        },
        true
    );


    [600, 1500, 2600].forEach(
        function (ms) {
            setTimeout(scheduleV2, ms);
        }
    );

})();


/*
 * OEE_JC_AUTOFETCH_V1
 *
 * The operator types or scans the number and the details
 * appear. No Enter, no Fetch button press.
 *
 * Fires once the box has been still for a moment, so a number
 * being typed digit by digit is not fetched half-written, and
 * never twice for the same value.
 */
(function () {

    if (window.__oeeJcAutofetchV1) {
        return;
    }

    window.__oeeJcAutofetchV1 = true;


    var timer = null;
    var lastSent = "";


    function fireV1() {

        var box =
            document.getElementById("machine-oee-jc-input");


        if (!box) {
            return;
        }


        var jc = String(box.value || "").trim();


        if (jc.length < 4 || jc === lastSent) {
            return;
        }


        /* a run is active: the box is not in play */
        if (document.querySelector(".oee-ui-jc-details-v58")) {
            return;
        }


        lastSent = jc;
        window.__extJcCandidateV1 = jc;


        var btn =
            document.getElementById("machine-oee-fetch-btn");


        if (btn) {
            btn.click();
        }
    }


    document.addEventListener(
        "input",
        function (ev) {

            var t = ev.target;

            if (!t || t.id !== "machine-oee-jc-input") {
                return;
            }


            if (timer) {
                clearTimeout(timer);
            }


            timer = setTimeout(fireV1, 700);
        },
        true
    );

})();


/*
 * OEE_EXTERNAL_ITEM_HOLD_V1
 *
 * The row sync fills the Item cell from the normally fetched
 * job card and writes a dash when there is none. An outside
 * job card has no such record, so the name it rendered was
 * being wiped a moment later.
 *
 * While an outside card is on screen, the cell is held to the
 * name from the sheet.
 */
(function () {

    if (window.__oeeExternalItemHoldV1) {
        return;
    }

    window.__oeeExternalItemHoldV1 = true;


    function runV1() {

        var card = window.__oeeExternalCardV1;


        if (!card || !card.item_name) {
            return;
        }


        /* only while the outside card is showing */
        if (!document.getElementById("oee-ext-jc-v1")) {
            return;
        }


        var cell =
            document.getElementById(
                "machine-oee-jc-item-v2"
            );


        if (!cell) {
            return;
        }


        var want = String(card.item_name).trim();


        if (cell.textContent.trim() !== want) {
            cell.textContent = want;
        }
    }


    var pending = null;


    function scheduleV1() {

        if (pending) {
            return;
        }

        pending = setTimeout(
            function () {
                pending = null;
                try {
                    runV1();
                } catch (_) {}
            },
            120
        );
    }


    try {

        new MutationObserver(scheduleV1)
            .observe(
                document.body,
                { childList: true, subtree: true }
            );

    } catch (_) {}


    [300, 900, 1800].forEach(
        function (ms) {
            setTimeout(scheduleV1, ms);
        }
    );

})();


/*
 * OEE_EXT_PRECHECK_V1
 *
 * The 404 came from asking JMS about a job card we already
 * know is not in JMS. The outside-job-card list is small and
 * changes once a fortnight, so it is loaded once per page and
 * checked before the fetch goes out.
 *
 * A known outside job card renders straight from that list and
 * never touches /api/quality_check/fetch, so there is no
 * failed request to log. Anything else goes through the normal
 * path untouched, and the not-found takeover still covers a
 * sheet uploaded after this page was opened.
 *
 * Chosen over changing that endpoint's status code, because it
 * is also called by two built Vue bundles whose handling of a
 * 404 cannot be read from the minified output.
 */
(function () {

    if (window.__oeeExtPrecheckV1) {
        return;
    }

    window.__oeeExtPrecheckV1 = true;


    var known = null;


    function loadV1() {

        fetch("/api/oee-machine/external-jc/list")
            .then(function (r) { return r.json(); })
            .then(function (j) {

                known = {};

                if (j && j.job_cards) {

                    j.job_cards.forEach(function (row) {

                        var key =
                            String(
                                row.job_card_no || ""
                            ).trim();

                        if (key) {
                            known[key] = row;
                        }
                    });
                }
            })
            .catch(function () {
                known = {};
            });
    }


    window.setTimeout(loadV1, 0);


    function hookV1() {

        var orig = window.machineOeeFetchJcV1;


        if (
            typeof orig !== "function"
            || orig.__extPreV1 === true
        ) {
            return;
        }


        var wrapped = function () {

            try {

                var box =
                    document.getElementById(
                        "machine-oee-jc-input"
                    );


                var jc =
                    String((box && box.value) || "").trim();


                if (
                    jc
                    && known
                    && Object.prototype.hasOwnProperty.call(
                        known, jc
                    )
                    && typeof window.__extRenderV1
                        === "function"
                ) {

                    window.__extRenderV1(known[jc], []);
                    return;
                }

            } catch (_) {}


            return orig.apply(this, arguments);
        };


        wrapped.__extPreV1 = true;

        window.machineOeeFetchJcV1 = wrapped;
    }


    hookV1();
    setTimeout(hookV1, 600);
    setTimeout(hookV1, 1500);
    setTimeout(hookV1, 3000);

})();


/*
 * OEE_FETCH_DEDUPE_V1
 *
 * Three independent places ask for the same process options
 * when a job card is fetched: the page's no-zone check, the
 * page's process loader, and the route-visibility block. Each
 * is legitimate on its own and none of them knows about the
 * others, which is how one job card produced four identical
 * requests and an item name that flickered while each
 * response re-rendered the row.
 *
 * Guarding each caller separately is what produced the mess in
 * the first place, so the de-duplication lives at the network
 * layer instead: identical GETs to these read-only endpoints
 * share one request for a few seconds.
 *
 * Read-only lookups only. Nothing that writes is touched.
 */
(function () {

    if (window.__oeeFetchDedupeV1) {
        return;
    }

    window.__oeeFetchDedupeV1 = true;


    var SHARE = [
        "/api/oee-machine/process-change-options",
        "/api/oee-machine/external-jc/lookup",
        "/api/oee-machine/external-jc/list"
    ];


    var TTL = 4000;

    var cache = {};


    var nativeFetch = window.fetch.bind(window);


    function shareableV1(url, init) {

        if (init && init.method
            && String(init.method).toUpperCase() !== "GET") {
            return false;
        }


        for (var i = 0; i < SHARE.length; i++) {
            if (url.indexOf(SHARE[i]) >= 0) {
                return true;
            }
        }


        return false;
    }


    window.fetch = function (input, init) {

        var url =
            (typeof input === "string")
                ? input
                : (input && input.url) || "";


        if (!shareableV1(url, init)) {
            return nativeFetch(input, init);
        }


        var now = Date.now();
        var hit = cache[url];


        if (hit && (now - hit.at) < TTL) {
            return hit.p.then(function (r) {
                return r.clone();
            });
        }


        var p = nativeFetch(input, init);


        cache[url] = { at: now, p: p };


        /* a failure must not be cached */
        p.catch(function () {
            if (cache[url] && cache[url].p === p) {
                delete cache[url];
            }
        });


        return p.then(function (r) {
            return r.clone();
        });
    };

})();

/*
 * OEE_EXT_NET_GUARD_V1
 *
 * OEE_EXT_PRECHECK_V1 only wraps machineOeeFetchJcV1, so the
 * page-reload path (fetchDetailsV58) still asked JMS about a
 * job card we already know is not in JMS, which is the 404 in
 * the console and the dash in the Item box.
 *
 * The guard sits at the network layer instead, so every caller
 * is covered whatever order they run in. A known outside job
 * card is answered from the uploaded sheet in the same shape
 * that endpoint returns. Anything else passes straight
 * through.
 */
(function () {
    if (window.__oeeExtNetGuardV1) { return; }
    window.__oeeExtNetGuardV1 = true;

    var TARGET = "/api/quality_check/fetch/";
    var knownP = null;

    function knownV1() {
        if (!knownP) {
            knownP = fetch("/api/oee-machine/external-jc/list")
                .then(function (r) { return r.json(); })
                .then(function (j) {
                    var m = {};
                    var rows = (j && j.job_cards) || [];
                    rows.forEach(function (row) {
                        var k =
                            String(row.job_card_no || "").trim();
                        if (k) { m[k] = row; }
                    });
                    return m;
                })
                .catch(function () { return {}; });
        }
        return knownP;
    }

    knownV1();

    function bodyV1(jc, row) {
        var qty = Number(row && row.qty) || 0;
        return {
            success: true,
            job_card_no: jc,
            is_external_jc: true,
            items: [{
                id: 0,
                job_card_no: jc,
                item_name:
                    String((row && row.item_name) || "").trim(),
                item_size:
                    String((row && row.item_size) || "").trim(),
                item_code: "",
                job_card_qty: qty,
                so_qty: qty,
                pending_qty: qty,
                actual_qty: 0,
                rejected_qty: 0,
                hold_qty: 0,
                wip_status: "",
                is_external_jc: true
            }]
        };
    }

    var nativeFetchExtV1 = window.fetch.bind(window);

    window.fetch = function (input, init) {
        var url =
            (typeof input === "string")
                ? input
                : (input && input.url) || "";

        if (url.indexOf(TARGET) < 0) {
            return nativeFetchExtV1(input, init);
        }

        var jc = "";

        try {
            jc = decodeURIComponent(
                url.split(TARGET)[1].split("?")[0]
            ).trim();
        } catch (_) { jc = ""; }

        if (!jc) {
            return nativeFetchExtV1(input, init);
        }

        return knownV1().then(function (map) {
            if (
                !Object.prototype.hasOwnProperty.call(map, jc)
            ) {
                return nativeFetchExtV1(input, init);
            }
            return new Response(
                JSON.stringify(bodyV1(jc, map[jc])),
                {
                    status: 200,
                    headers: {
                        "Content-Type": "application/json"
                    }
                }
            );
        });
    };
})();

/*
 * OEE_ANYSTAGE_START_BTN_V1
 *
 * A job card whose material sits at another stage never gets a
 * ready card, so it never gets a Start button. The fallback
 * card drawn in the result host is wiped by a later render, so
 * the button lives beside the Process / Setup row instead,
 * which is stable, and appears only while the page itself is
 * offering no Start and no run is active.
 *
 * These runs go to start-run-oee-only: they record the OEE
 * entry and never touch traceability.
 */
(function () {
    if (window.__oeeAnyStageStartV1) { return; }
    window.__oeeAnyStageStartV1 = true;

    var BTN_ID = "oee-anystage-start-v2";
    var BAR_ID = "oee-anystage-start-bar-v2";

    function ctxV1() {
        return window.NMTG_MACHINE_OEE_CONTEXT || {};
    }

    function visibleV1(el) {
        if (!el) { return false; }
        var r = el.getBoundingClientRect();
        return (r.width > 0 || r.height > 0);
    }

    function runActiveV1() {
        return visibleV1(
            document.getElementById(
                "machine-oee-production-entry-v1"
            )
        );
    }

    function pageHasStartV1() {
        var externalStart =
            document.getElementById("oee-ext-start-v1");

        if (visibleV1(externalStart)) {
            return true;
        }
        var all =
            document.querySelectorAll(".machine-start-btn-v1");
        for (var i = 0; i < all.length; i++) {
            if (all[i].id === BTN_ID) { continue; }
            if (visibleV1(all[i])) { return true; }
        }
        return false;
    }

    function pickedV1() {
        var tag =
            document.querySelector(
                "#machine-oee-process-select-v2 .pc-tag-v1"
            )
            || document.querySelector(
                "#machine-oee-process-change-v1 .pc-tag-v1"
            );

        if (!tag) { return ""; }

        return String(
            (tag.firstChild && tag.firstChild.nodeValue)
            || tag.textContent
            || ""
        ).replace(/[\u00d7x]\s*$/i, "").trim();
    }

    function jcV1() {
        var box =
            document.getElementById("machine-oee-jc-input");
        return String((box && box.value) || "").trim();
    }

    function itemV1() {
        var cell =
            document.getElementById("machine-oee-jc-item-v2");
        var v =
            String((cell && cell.textContent) || "").trim();
        return (v === "\u2014") ? "" : v;
    }

    function removeV1() {
        var bar = document.getElementById(BAR_ID);
        if (bar && bar.parentElement) {
            bar.parentElement.removeChild(bar);
        }
    }

    async function startV1(btn) {

        var proc = pickedV1();

        if (!proc) {
            ERP.toast("Select a process first.", "warn");
            return;
        }

        var shift =
            document.getElementById("machine-oee-shift-v1");

        var shiftName =
            String((shift && shift.value) || "").trim();

        if (!shiftName) {
            ERP.toast("Please select Shift first.", "warn");
            return;
        }

        btn.disabled = true;
        btn.textContent = "Starting...";

        try {

            var r =
                await fetch(
                    "/api/oee-machine/start-run-oee-only",
                    {
                        method: "POST",
                        headers: {
                            "Content-Type": "application/json"
                        },
                        body: JSON.stringify({
                            machine_id: ctxV1().machine_id,
                            job_card_no: jcV1(),
                            process_name: proc,
                            shift_name: shiftName,
                            entry_date: String(document.getElementById('oee-ui-date-v58')?.value || '').trim(),
                            operator_master_id:
                                (
                                    typeof window
                                        .machineOeeActualOperatorIdV1
                                    === "function"
                                        ? window
                                            .machineOeeActualOperatorIdV1()
                                        : null
                                )
                        })
                    }
                );

            var o = await r.json();

            if (!r.ok || o.success === false) {
                throw new Error(
                    o.error || "Unable to start Job Card."
                );
            }

            try {
                        sessionStorage.setItem(
                            "nmtg_oee_start_date_once_v1",
                            JSON.stringify({
                                machine_id: String(
                                    (window.NMTG_MACHINE_OEE_CONTEXT || {}).machine_id || ""
                                ),
                                entry_date: String(
                                    document.getElementById("oee-ui-date-v58")?.value || ""
                                ).trim(),
                                shift_name: shiftName
                            })
                        );
            } catch (_) {}
            window.location.reload();

        } catch (e) {

            btn.disabled = false;
            btn.textContent =
                "Start on " + (ctxV1().machine_no || "machine");

            ERP.toast(
                e.message || "Unable to start Job Card.",
                "error"
            );
        }
    }

    function syncV1() {

        var row = document.querySelector(".jcrow-v2");

        if (
            !row
            || runActiveV1()
            || pageHasStartV1()
            || !jcV1()
            || !pickedV1()
        ) {
            removeV1();
            return;
        }

        if (document.getElementById(BTN_ID)) { return; }

        var bar = document.createElement("div");

        bar.id = BAR_ID;
        bar.style.cssText =
            "display:flex;justify-content:flex-end;margin:10px 0 0 0;";

        var btn = document.createElement("button");

        btn.type = "button";
        btn.id = BTN_ID;
        btn.className = "machine-start-btn-v1";
        btn.textContent =
            "Start on " + (ctxV1().machine_no || "machine");

        btn.addEventListener("click", function () {
            startV1(btn);
        });

        bar.appendChild(btn);

        if (row.parentElement) {
            row.parentElement.insertBefore(bar, row.nextSibling);
        }
    }

    var pend = null;

    function scheduleV1() {
        if (pend) { return; }
        pend = setTimeout(function () {
            pend = null;
            try { syncV1(); } catch (_) {}
        }, 150);
    }

    try {
        new MutationObserver(scheduleV1).observe(
            document.body,
            { childList: true, subtree: true }
        );
    } catch (_) {}

    document.addEventListener("click", scheduleV1, true);
    document.addEventListener("change", scheduleV1, true);

    [400, 1000, 2000].forEach(function (ms) {
        setTimeout(scheduleV1, ms);
    });
})();