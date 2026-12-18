(function () {
    "use strict";

    const STORAGE_KEY = "jms_sidebar_collapsed";

    function isDesktop() {
        return window.matchMedia("(min-width: 769px)").matches;
    }

    function applyState(collapsed) {

        document.documentElement.classList.remove(
            "sidebar-collapsed-preload"
        );

        if (!isDesktop()) {
            document.body.classList.remove("sidebar-collapsed");
            return;
        }

        document.body.classList.toggle("sidebar-collapsed", collapsed);

        const icon = document.getElementById("erp-sidebar-collapse-icon");
        const btn = document.getElementById("erp-sidebar-collapse");

        if (icon) {
            icon.className = collapsed
                ? "fa fa-angle-right"
                : "fa fa-angle-left";
        }

        if (btn) {
            btn.title = collapsed
                ? "Expand sidebar"
                : "Collapse sidebar";
        }
    }

    function toggleSidebar() {

        if (!isDesktop()) return;

        const collapsed =
            !document.body.classList.contains("sidebar-collapsed");

        localStorage.setItem(
            STORAGE_KEY,
            collapsed ? "1" : "0"
        );

        applyState(collapsed);
    }

    function searchModules() {

        if (document.body.classList.contains("sidebar-collapsed")) {
            localStorage.setItem(STORAGE_KEY, "0");
            applyState(false);
        }

        const query = window.prompt("Search modules");

        if (query === null) return;

        const needle = query.trim().toLowerCase();

        if (!needle) return;

        const links = Array.from(
            document.querySelectorAll(".sidebar-links .sidebar-link")
        );

        const match = links.find(function (link) {
            return link.textContent
                .trim()
                .toLowerCase()
                .includes(needle);
        });

        if (match) {
            window.location.href = match.href;
        }
    }

    document.addEventListener("DOMContentLoaded", function () {

        const stored = localStorage.getItem(STORAGE_KEY);

        /* Default is expanded */
        applyState(stored === "1");

        const collapseBtn =
            document.getElementById("erp-sidebar-collapse");

        if (collapseBtn) {
            collapseBtn.addEventListener("click", toggleSidebar);
        }

        const searchBtn =
            document.getElementById("erp-sidebar-search-btn");

        if (searchBtn) {
            searchBtn.addEventListener("click", searchModules);
        }

    });

    document.addEventListener("keydown", function (event) {

        if (
            (event.ctrlKey || event.metaKey) &&
            event.key.toLowerCase() === "k"
        ) {
            event.preventDefault();
            searchModules();
        }
    });

    window.addEventListener("resize", function () {
        const stored = localStorage.getItem(STORAGE_KEY);
        applyState(stored === "1");
    });

})();


/* =========================================================
   COLLAPSED_DATE_FILTER_FLYOUT_V1
========================================================= */

(function () {
    "use strict";

    const FILTER_KEY = "jms_filter_date";


    function getElements() {
        return {
            root:
                document.getElementById(
                    "sidebar-date-filter"
                ),

            toggle:
                document.getElementById(
                    "erp-date-filter-toggle"
                ),

            popover:
                document.getElementById(
                    "erp-date-filter-popover"
                ),

            input:
                document.getElementById(
                    "global-date-filter"
                ),

            clear:
                document.querySelector(
                    "#sidebar-date-filter .sidebar-date-clear"
                ),

            dot:
                document.getElementById(
                    "erp-date-active-dot"
                )
        };
    }


    function sidebarIsCollapsed() {
        return (
            window.matchMedia(
                "(min-width: 769px)"
            ).matches &&
            document.body.classList.contains(
                "sidebar-collapsed"
            )
        );
    }


    function closeDateFlyout() {

        const el = getElements();

        if (!el.root) {
            return;
        }

        el.root.classList.remove(
            "date-flyout-open"
        );

        if (el.toggle) {
            el.toggle.setAttribute(
                "aria-expanded",
                "false"
            );
        }
    }


    function openDateFlyout() {

        const el = getElements();

        if (
            !el.root ||
            !el.toggle ||
            !sidebarIsCollapsed()
        ) {
            return;
        }

        el.root.classList.add(
            "date-flyout-open"
        );

        el.toggle.setAttribute(
            "aria-expanded",
            "true"
        );


        /*
         * Put keyboard focus directly onto the
         * existing date field.
         */
        window.setTimeout(function () {

            if (el.input) {
                el.input.focus();
            }

        }, 40);
    }


    function toggleDateFlyout() {

        const el = getElements();

        if (!el.root) {
            return;
        }

        if (
            el.root.classList.contains(
                "date-flyout-open"
            )
        ) {
            closeDateFlyout();
        }
        else {
            openDateFlyout();
        }
    }


    function syncDateIndicator() {

        const el = getElements();

        if (!el.root) {
            return;
        }

        let value = "";

        if (
            el.input &&
            el.input.value
        ) {
            value = el.input.value;
        }
        else {
            try {
                value =
                    localStorage.getItem(
                        FILTER_KEY
                    ) || "";
            }
            catch (error) {
                value = "";
            }
        }


        const active = Boolean(value);


        el.root.classList.toggle(
            "has-active-date",
            active
        );


        if (el.dot) {
            el.dot.hidden = !active;
        }


        if (el.toggle) {

            el.toggle.title = active
                ? "Date filter active: " + value
                : "Filter by date";

        }
    }


    /*
     * Public helper.
     * Existing filter logic does not depend on this,
     * but it allows indicator refresh when needed.
     */
    window.updateSidebarDateFilterIndicator =
        syncDateIndicator;


    document.addEventListener(
        "DOMContentLoaded",
        function () {

            const el = getElements();

            /*
             * Pages without the sidebar date filter
             * require no further work.
             */
            if (!el.root) {
                return;
            }


            if (el.toggle) {

                el.toggle.addEventListener(
                    "click",
                    function (event) {

                        event.preventDefault();
                        event.stopPropagation();

                        toggleDateFlyout();

                    }
                );

            }


            if (el.popover) {

                el.popover.addEventListener(
                    "click",
                    function (event) {

                        /*
                         * Clicking inside the flyout
                         * must not close it.
                         */
                        event.stopPropagation();

                    }
                );

            }


            if (el.input) {

                el.input.addEventListener(
                    "change",
                    function () {

                        /*
                         * Existing inline onchange first
                         * updates the actual filter.
                         * Indicator refreshes afterwards.
                         */
                        window.setTimeout(
                            syncDateIndicator,
                            0
                        );

                    }
                );

            }


            if (el.clear) {

                el.clear.addEventListener(
                    "click",
                    function () {

                        window.setTimeout(
                            syncDateIndicator,
                            0
                        );

                    }
                );

            }


            /*
             * Click outside closes the flyout.
             */
            document.addEventListener(
                "click",
                function () {

                    closeDateFlyout();

                }
            );


            /*
             * Escape closes the flyout.
             */
            document.addEventListener(
                "keydown",
                function (event) {

                    if (event.key === "Escape") {
                        closeDateFlyout();
                    }

                }
            );


            /*
             * Initial active-date indicator.
             */
            window.setTimeout(
                syncDateIndicator,
                0
            );

        }
    );


    /*
     * If sidebar is expanded while the date
     * flyout is open, close the floating state.
     */
    window.addEventListener(
        "resize",
        function () {

            if (!sidebarIsCollapsed()) {
                closeDateFlyout();
            }

        }
    );

})();

/* =========================================================
   ERP_COMMAND_PALETTE_V1
========================================================= */

(function () {
    "use strict";

    let selectedIndex = 0;
    let visibleCommands = [];


    function getElements() {

        return {
            overlay:
                document.getElementById(
                    "erp-command-overlay"
                ),

            input:
                document.getElementById(
                    "erp-command-input"
                ),

            list:
                document.getElementById(
                    "erp-command-list"
                )
        };

    }


    function getCommands() {

        const links = Array.from(
            document.querySelectorAll(
                ".sidebar-links .sidebar-link"
            )
        );


        return links
            .map(function (link) {

                const textNode =
                    link.querySelector(
                        ".sidebar-text"
                    );

                const name = textNode
                    ? textNode.textContent.trim()
                    : link.textContent.trim();


                return {
                    name: name,
                    url: link.href
                };

            })
            .filter(function (command) {

                return (
                    command.name &&
                    command.url
                );

            });

    }


    function selectIndex(index) {

        const el = getElements();

        if (!el.list || !visibleCommands.length) {
            return;
        }


        if (index < 0) {
            index = visibleCommands.length - 1;
        }


        if (index >= visibleCommands.length) {
            index = 0;
        }


        selectedIndex = index;


        const items = Array.from(
            el.list.querySelectorAll(
                ".erp-command-item"
            )
        );


        items.forEach(
            function (item, itemIndex) {

                const selected =
                    itemIndex === selectedIndex;

                item.classList.toggle(
                    "is-selected",
                    selected
                );

                item.setAttribute(
                    "aria-selected",
                    selected ? "true" : "false"
                );

            }
        );


        const current =
            items[selectedIndex];

        if (current) {

            current.scrollIntoView({
                block: "nearest"
            });

        }

    }


    function renderCommands(query) {

        const el = getElements();

        if (!el.list) {
            return;
        }


        const needle =
            (query || "")
                .trim()
                .toLowerCase();


        visibleCommands =
            getCommands().filter(
                function (command) {

                    return (
                        !needle ||
                        command.name
                            .toLowerCase()
                            .includes(needle)
                    );

                }
            );


        el.list.innerHTML = "";


        if (!visibleCommands.length) {

            const empty =
                document.createElement("div");

            empty.className =
                "erp-command-empty";

            empty.textContent =
                "No matching module found";

            el.list.appendChild(empty);

            selectedIndex = -1;

            return;

        }


        visibleCommands.forEach(
            function (command, index) {

                const button =
                    document.createElement("button");

                button.type = "button";

                button.className =
                    "erp-command-item";

                button.setAttribute(
                    "role",
                    "option"
                );


                const name =
                    document.createElement("span");

                name.className =
                    "erp-command-item-name";

                name.textContent =
                    command.name;


                const type =
                    document.createElement("span");

                type.className =
                    "erp-command-item-type";

                type.textContent =
                    "Module";


                button.appendChild(name);
                button.appendChild(type);


                button.addEventListener(
                    "mouseenter",
                    function () {

                        selectIndex(index);

                    }
                );


                button.addEventListener(
                    "click",
                    function () {

                        window.location.href =
                            command.url;

                    }
                );


                el.list.appendChild(button);

            }
        );


        selectIndex(0);

    }


    function openCommandPalette() {

        const el = getElements();

        if (
            !el.overlay ||
            !el.input ||
            !el.list
        ) {
            return;
        }


        el.overlay.hidden = false;

        el.overlay.setAttribute(
            "aria-hidden",
            "false"
        );


        el.input.value = "";

        renderCommands("");


        window.setTimeout(
            function () {

                el.input.focus();

            },
            20
        );

    }


    function closeCommandPalette() {

        const el = getElements();

        if (!el.overlay) {
            return;
        }


        el.overlay.hidden = true;

        el.overlay.setAttribute(
            "aria-hidden",
            "true"
        );

    }


    function chooseCurrentCommand() {

        if (
            selectedIndex < 0 ||
            selectedIndex >= visibleCommands.length
        ) {
            return;
        }


        const command =
            visibleCommands[selectedIndex];


        if (command && command.url) {

            window.location.href =
                command.url;

        }

    }


    function initializePalette() {

        const el = getElements();

        if (
            !el.overlay ||
            !el.input ||
            !el.list
        ) {
            return;
        }


        el.input.addEventListener(
            "input",
            function () {

                renderCommands(
                    el.input.value
                );

            }
        );


        el.input.addEventListener(
            "keydown",
            function (event) {

                if (event.key === "ArrowDown") {

                    event.preventDefault();

                    selectIndex(
                        selectedIndex + 1
                    );

                    return;

                }


                if (event.key === "ArrowUp") {

                    event.preventDefault();

                    selectIndex(
                        selectedIndex - 1
                    );

                    return;

                }


                if (event.key === "Enter") {

                    event.preventDefault();

                    chooseCurrentCommand();

                    return;

                }


                if (event.key === "Escape") {

                    event.preventDefault();

                    closeCommandPalette();

                }

            }
        );


        el.overlay.addEventListener(
            "mousedown",
            function (event) {

                if (event.target === el.overlay) {

                    closeCommandPalette();

                }

            }
        );

    }


    /*
     * CAPTURE click before the older sidebar search
     * listener can run window.prompt().
     */
    document.addEventListener(
        "click",
        function (event) {

            const button =
                event.target.closest(
                    "#erp-sidebar-search-btn"
                );


            if (!button) {
                return;
            }


            event.preventDefault();

            event.stopImmediatePropagation();

            openCommandPalette();

        },
        true
    );


    /*
     * CAPTURE Ctrl+K before the legacy handler.
     */
    document.addEventListener(
        "keydown",
        function (event) {

            if (
                (event.ctrlKey || event.metaKey) &&
                event.key.toLowerCase() === "k"
            ) {

                event.preventDefault();

                event.stopImmediatePropagation();

                openCommandPalette();

            }

        },
        true
    );


    /*
     * ESC also works when focus is elsewhere.
     */
    document.addEventListener(
        "keydown",
        function (event) {

            const el = getElements();

            if (
                event.key === "Escape" &&
                el.overlay &&
                !el.overlay.hidden
            ) {

                event.preventDefault();

                closeCommandPalette();

            }

        }
    );


    if (document.readyState === "loading") {

        document.addEventListener(
            "DOMContentLoaded",
            initializePalette
        );

    }
    else {

        initializePalette();

    }

})();

/* =========================================================
   ERP_DYNAMIC_PAGE_HEADER_V1
========================================================= */

(function () {
    "use strict";


    function syncSidebarPageHeader() {

        const headerIcon =
            document.getElementById(
                "erp-current-page-icon"
            );

        const headerName =
            document.getElementById(
                "erp-current-page-name"
            );


        if (!headerIcon || !headerName) {
            return;
        }


        /*
         * The active navigation item is already determined
         * by the existing Jinja/sidebar permission logic.
         */
        const activeLink =
            document.querySelector(
                ".sidebar-links .sidebar-link.active"
            );


        if (!activeLink) {

            headerName.textContent = "NMTG";

            headerIcon.innerHTML =
                '<i class="fa fa-industry" aria-hidden="true"></i>';

            return;
        }


        const activeText =
            activeLink.querySelector(
                ".sidebar-text"
            );


        const activeIcon =
            activeLink.querySelector(
                ".sidebar-icon"
            );


        /*
         * Page name
         */
        if (activeText) {

            headerName.textContent =
                activeText.textContent.trim();

        }
        else {

            headerName.textContent =
                activeLink.textContent.trim();

        }


        /*
         * Reuse the exact same icon already shown
         * beside the active navigation item.
         */
        if (activeIcon) {

            headerIcon.innerHTML =
                activeIcon.innerHTML;

        }
        else {

            headerIcon.innerHTML =
                '<i class="fa fa-file-o" aria-hidden="true"></i>';

        }

    }


    if (document.readyState === "loading") {

        document.addEventListener(
            "DOMContentLoaded",
            syncSidebarPageHeader
        );

    }
    else {

        syncSidebarPageHeader();

    }


    /*
     * Public helper in case a future page changes
     * its active navigation state dynamically.
     */
    window.syncSidebarPageHeader =
        syncSidebarPageHeader;

})();

/* =========================================================
   ERP_HEADER_MENU_THEME_V1
========================================================= */

(function () {
    "use strict";

    const THEME_KEY = "jms_theme";


    function elements() {

        return {
            header:
                document.querySelector(
                    ".erp-current-page"
                ),

            menu:
                document.getElementById(
                    "erp-header-menu"
                ),

            reload:
                document.getElementById(
                    "erp-header-reload"
                ),

            theme:
                document.getElementById(
                    "erp-header-theme-toggle"
                ),

            themeIcon:
                document.getElementById(
                    "erp-header-theme-icon"
                )
        };

    }


    function menuIsOpen() {

        const el = elements();

        return Boolean(
            el.menu &&
            !el.menu.hidden
        );

    }


    function openMenu() {

        const el = elements();

        if (!el.menu || !el.header) {
            return;
        }

        el.menu.hidden = false;

        el.header.setAttribute(
            "aria-expanded",
            "true"
        );

    }


    function closeMenu() {

        const el = elements();

        if (!el.menu || !el.header) {
            return;
        }

        el.menu.hidden = true;

        el.header.setAttribute(
            "aria-expanded",
            "false"
        );

    }


    function toggleMenu() {

        if (menuIsOpen()) {
            closeMenu();
        }
        else {
            openMenu();
        }

    }


    function isDark() {

        return document.documentElement
            .classList
            .contains("jms-dark-theme");

    }


    function syncThemeIcon() {

        const el = elements();

        if (!el.themeIcon) {
            return;
        }

        el.themeIcon.className =
            isDark()
                ? "fa fa-sun-o"
                : "fa fa-moon-o";

    }


    function toggleTheme() {

        const nextDark = !isDark();

        document.documentElement
            .classList
            .toggle(
                "jms-dark-theme",
                nextDark
            );

        try {

            localStorage.setItem(
                THEME_KEY,
                nextDark ? "dark" : "light"
            );

        }
        catch (error) {}

        syncThemeIcon();

        closeMenu();

    }


    function initializeHeaderMenu() {

        const el = elements();

        if (!el.header || !el.menu) {
            return;
        }


        /*
         * Existing dynamic page header stays unchanged.
         * We only make the whole header clickable.
         */
        el.header.setAttribute(
            "role",
            "button"
        );

        el.header.setAttribute(
            "tabindex",
            "0"
        );

        el.header.setAttribute(
            "aria-haspopup",
            "menu"
        );

        el.header.setAttribute(
            "aria-expanded",
            "false"
        );


        el.header.addEventListener(
            "click",
            function (event) {

                event.stopPropagation();

                toggleMenu();

            }
        );


        el.header.addEventListener(
            "keydown",
            function (event) {

                if (
                    event.key === "Enter" ||
                    event.key === " "
                ) {

                    event.preventDefault();

                    toggleMenu();

                }

                if (event.key === "Escape") {

                    closeMenu();

                }

            }
        );


        el.menu.addEventListener(
            "click",
            function (event) {

                event.stopPropagation();

            }
        );


        if (el.reload) {

            el.reload.addEventListener(
                "click",
                function () {

                    window.location.reload();

                }
            );

        }


        if (el.theme) {

            el.theme.addEventListener(
                "click",
                toggleTheme
            );

        }


        document.addEventListener(
            "click",
            closeMenu
        );


        document.addEventListener(
            "keydown",
            function (event) {

                if (event.key === "Escape") {
                    closeMenu();
                }

            }
        );


        syncThemeIcon();

    }


    if (document.readyState === "loading") {

        document.addEventListener(
            "DOMContentLoaded",
            initializeHeaderMenu
        );

    }
    else {

        initializeHeaderMenu();

    }


    window.syncJmsThemeIcon =
        syncThemeIcon;

})();


// NMTG_UPCOMING_DD_PANEL_V1
(function () {
    "use strict";

    function initializeUpcomingDdPanel() {
        const trigger = document.getElementById(
            "erp-sidebar-notification-btn"
        );
        const panel = document.getElementById("nmtg-dd-panel");
        const overlay = document.getElementById(
            "nmtg-dd-panel-overlay"
        );
        const closeButton = document.getElementById(
            "nmtg-dd-panel-close"
        );

        if (!trigger || !panel || !overlay || !closeButton) {
            return;
        }

        let previousFocus = null;

        trigger.setAttribute("aria-haspopup", "dialog");
        trigger.setAttribute("aria-controls", "nmtg-dd-panel");
        trigger.setAttribute("aria-expanded", "false");
        trigger.title = "Delivery Notifications";

        function closePanel() {
            if (panel.hidden) return;

            panel.hidden = true;
            overlay.hidden = true;
            document.body.classList.remove("nmtg-dd-panel-open");
            trigger.setAttribute("aria-expanded", "false");

            if (previousFocus && previousFocus.isConnected) {
                previousFocus.focus();
            }
        }

        function openPanel() {
            if (!panel.hidden) return;

            previousFocus = document.activeElement;
            panel.hidden = false;
            overlay.hidden = false;
            document.body.classList.add("nmtg-dd-panel-open");
            trigger.setAttribute("aria-expanded", "true");
            closeButton.focus();
        }

        trigger.addEventListener("click", function () {
            if (panel.hidden) {
                openPanel();
            } else {
                closePanel();
            }
        });

        closeButton.addEventListener("click", closePanel);
        overlay.addEventListener("click", closePanel);

        document.addEventListener("keydown", function (event) {
            if (panel.hidden) return;

            if (event.key === "Escape") {
                event.preventDefault();
                closePanel();
            }

            if (event.key === "Tab") {
                const focusable = Array.from(
                    panel.querySelectorAll(
                        'button:not([disabled]), a[href], ' +
                        'input:not([disabled]), [tabindex="0"]'
                    )
                ).filter(function (el) {
                    return el.getClientRects().length > 0;
                });

                if (!focusable.length) {
                    event.preventDefault();
                    panel.focus();
                    return;
                }

                const first = focusable[0];
                const last = focusable[focusable.length - 1];

                if (event.shiftKey &&
                    document.activeElement === first) {
                    event.preventDefault();
                    last.focus();
                } else if (!event.shiftKey &&
                    document.activeElement === last) {
                    event.preventDefault();
                    first.focus();
                }
            }
        });
    }

    if (document.readyState === "loading") {
        document.addEventListener(
            "DOMContentLoaded",
            initializeUpcomingDdPanel
        );
    } else {
        initializeUpcomingDdPanel();
    }
})();

// NMTG_DD_ERP_STYLE_V3
(function () {
    "use strict";

    const endpoint = "/api/dispatch-planning/upcoming-deliveries";

    function node(tag, className, text) {
        const e = document.createElement(tag);
        if (className) e.className = className;
        if (text !== undefined) e.textContent = String(text);
        return e;
    }

    function formatDate(iso) {
        const p = String(iso || "").split("-");
        return p.length === 3
            ? p[2] + "/" + p[1] + "/" + p[0]
            : String(iso || "-");
    }

    function targetUrl(item) {
        const q = new URLSearchParams({
            item_id: String(item.item_id),
            date: String(item.delivery_date),
            production_status: String(item.production_status || "")
        });
        return "/dispatch-planning?" + q.toString();
    }

    function urgencyText(days) {
        if (days === 0) return "Due Today";
        if (days < 0) return Math.abs(days) + " Days Overdue";
        return days === 1 ? "1 Day Left" : days + " Days Left";
    }

    function createNotification(item, conflict) {
        const link = node(
            "a",
            "nmtg-dd-v3-item" + (item.is_read ? " is-read" : " is-unread")
        );
        link.href = targetUrl(item);
        link.title = "Open FG record in Dispatch Planning";

        const avatar = node("span", "nmtg-dd-v3-avatar");
        avatar.setAttribute("aria-hidden", "true");

        const icon = node("i", "fa fa-cube");
        avatar.appendChild(icon);
        link.appendChild(avatar);

        if (!item.is_read) {
            const unreadDot = node("span", "nmtg-dd-v4-unread-dot");
            unreadDot.setAttribute("aria-label", "Unread");
            link.appendChild(unreadDot);
        }

        const content = node("div", "nmtg-dd-v3-content");
        const product = node(
            "div",
            "nmtg-dd-v3-product",
            item.assembly_name || "Unnamed Assembly"
        );
        content.appendChild(product);

        const customer = node(
            "div",
            "nmtg-dd-v3-customer",
            item.customer_name || "-"
        );
        content.appendChild(customer);

        const details = node("div", "nmtg-dd-v3-details");
        details.appendChild(
            node("span", "", "SO: " + (item.so_no || "-"))
        );
        details.appendChild(
            node("span", "", "WO: " + (item.work_order_no || "-"))
        );
        content.appendChild(details);

        const bottom = node("div", "nmtg-dd-v3-bottom");
        const days = Number(item.days_remaining);

        const urgency = node(
            "span",
            "nmtg-dd-v3-urgency" +
                (days === 0 ? " due" : ""),
            conflict ? "Verify Delivery Date" : urgencyText(days)
        );

        if (conflict) urgency.classList.add("conflict");

        bottom.appendChild(urgency);
        bottom.appendChild(
            node("span", "nmtg-dd-v3-date", formatDate(item.delivery_date))
        );

        content.appendChild(bottom);
        link.appendChild(content);

        // NMTG_DD_READ_ACTIONS_V1
        link.addEventListener("click", async function (event) {
            if (
                event.defaultPrevented ||
                event.button !== 0 ||
                event.ctrlKey ||
                event.metaKey ||
                event.shiftKey ||
                event.altKey
            ) {
                return;
            }

            event.preventDefault();

            if (link.dataset.navigating === "1") return;
            link.dataset.navigating = "1";

            try {
                const response = await fetch(
                    "/api/dispatch-planning/notifications/mark-read",
                    {
                        method: "POST",
                        credentials: "same-origin",
                        headers: {
                            "Content-Type": "application/json"
                        },
                        body: JSON.stringify({
                            notification_key: item.notification_key
                        })
                    }
                );

                const result = await response.json();

                if (!response.ok || !result.success) {
                    throw Error(result.error || "Mark Read failed");
                }
            } catch (error) {
                console.error(
                    "[DD Notifications] Mark Read failed:",
                    error
                );
                // Navigation remains available even if read update fails.
            }

            window.location.assign(link.href);
        });

        return link;
    }


    // NMTG_HISTORICAL_REVIEW_UI_V1
    function createHistoricalReview(item) {
        const link = node("a", "nmtg-dd-v3-item is-read");
        link.href = targetUrl(item);
        link.title = "Review historical delivery in Dispatch Planning";
        link.style.borderLeft = "3px solid #d97706";

        const avatar = node("span", "nmtg-dd-v3-avatar");
        avatar.appendChild(node("i", "fa fa-history"));
        link.appendChild(avatar);

        const content = node("div", "nmtg-dd-v3-content");
        content.appendChild(node(
            "div", "nmtg-dd-v3-product",
            item.assembly_name || "Unnamed Assembly"
        ));
        content.appendChild(node(
            "div", "nmtg-dd-v3-customer",
            item.customer_name || "-"
        ));

        const details = node("div", "nmtg-dd-v3-details");
        details.appendChild(node(
            "span", "", "SO: " + (item.so_no || "-")
        ));
        details.appendChild(node(
            "span", "", "WO: " + (item.work_order_no || "-")
        ));
        content.appendChild(details);

        const bottom = node("div", "nmtg-dd-v3-bottom");
        const urgency = node(
            "span", "nmtg-dd-v3-urgency",
            String(item.overdue_days || 0) + " Days Overdue"
        );
        urgency.style.color = "#b91c1c";
        bottom.appendChild(urgency);
        bottom.appendChild(node(
            "span", "nmtg-dd-v3-date",
            formatDate(item.delivery_date)
        ));
        content.appendChild(bottom);

        const state = item.dispatch_state === "PARTIAL_REVIEW_REQUIRED"
            ? "Partial Dispatch - Review Required"
            : "Dispatch Unverified - Review Required";

        const status = node("div", "", state);
        status.style.cssText =
            "font-size:11px;color:#92400e;margin-top:6px";
        content.appendChild(status);

        if (item.date_conflict) {
            const warning = node(
                "div", "", "Delivery Date Conflict - Verify"
            );
            warning.style.cssText =
                "font-size:11px;color:#b91c1c;margin-top:4px";
            content.appendChild(warning);
        }

        link.appendChild(content);
        return link;
    }

    function initialize() {
        const trigger = document.getElementById(
            "erp-sidebar-notification-btn"
        );
        const panel = document.getElementById("nmtg-dd-panel");
        const body = panel &&
            panel.querySelector(".nmtg-dd-panel-body");

        if (!trigger || !panel || !body) return;

        const title = document.getElementById("nmtg-dd-panel-title");
        if (title) title.textContent = "Notifications";

        const subtitle = panel.querySelector(
            ".nmtg-dd-panel-header p"
        );
        if (subtitle) subtitle.hidden = true;

        let sequence = 0;
        let records = [];
        let conflicts = [];
        let historicalReview = [];

        const panelHeader = panel.querySelector(
            ".nmtg-dd-panel-header"
        );
        const closeButton = document.getElementById(
            "nmtg-dd-panel-close"
        );

        const markAllButton = node(
            "button",
            "nmtg-dd-mark-all-read"
        );
        markAllButton.type = "button";
        markAllButton.title = "Mark all notifications as read";
        markAllButton.setAttribute(
            "aria-label",
            "Mark all notifications as read"
        );

        const markAllIcon = node("i", "fa fa-check-double");
        // Font Awesome 4.7 uses fa-check for this action.
        markAllIcon.className = "fa fa-check";
        markAllIcon.setAttribute("aria-hidden", "true");
        markAllButton.appendChild(markAllIcon);

        if (panelHeader && closeButton) {
            panelHeader.insertBefore(markAllButton, closeButton);
        }
        // NMTG_DD_READ_UI_V4
        let activeTab = "all";
        const badge = document.getElementById("erp-notification-count");

        function updateBadge(count) {
            if (!badge) return;
            const value = Math.max(0, Number(count) || 0);
            badge.textContent = value > 99 ? "99+" : String(value);
            badge.hidden = value === 0;
        }

        const wrapper = node("div", "nmtg-dd-v3-wrapper");

        const tabs = node("div", "nmtg-dd-v3-tabs");

        const all = node("button", "active", "All");
        all.type = "button";
        all.setAttribute("aria-pressed", "true");

        const unread = node("button", "", "Unread");
        unread.type = "button";
        unread.disabled = false;
        unread.title = "Show unread delivery notifications";

        tabs.appendChild(all);
        tabs.appendChild(unread);

        const reviewTab = node("button", "", "Review (0)");
        reviewTab.type = "button";
        reviewTab.title = "Historical overdue deliveries requiring review";
        tabs.appendChild(reviewTab);
        wrapper.appendChild(tabs);

        const searchBox = node("div", "nmtg-dd-v3-search");
        const searchIcon = node("i", "fa fa-search");
        searchIcon.setAttribute("aria-hidden", "true");
        searchBox.appendChild(searchIcon);

        const search = node("input");
        search.type = "search";
        search.placeholder = "Search SO No. / Customer Name";
        search.setAttribute(
            "aria-label", "Search delivery notifications"
        );

        searchBox.appendChild(search);
        wrapper.appendChild(searchBox);

        const count = node("div", "nmtg-dd-v3-count");
        wrapper.appendChild(count);

        const list = node("div", "nmtg-dd-v3-list");
        wrapper.appendChild(list);

        body.replaceChildren(wrapper);

        function render() {
            const q = search.value.trim().toLowerCase();

            const matches = function (item) {
                return !q || [
                    item.so_no,
                    item.customer_name
                ].some(function (value) {
                    return String(value || "")
                        .toLowerCase().includes(q);
                });
            };

            if (activeTab === "review") {
                const visibleReview = historicalReview.filter(matches);
                count.textContent = visibleReview.length +
                    " Historical Records - Dispatch Review Required";

                const fragment = document.createDocumentFragment();

                if (!visibleReview.length) {
                    fragment.appendChild(node(
                        "div", "nmtg-dd-v3-empty",
                        q ? "No historical records match your search."
                          : "No historical deliveries require review."
                    ));
                }

                visibleReview.forEach(function (item) {
                    fragment.appendChild(createHistoricalReview(item));
                });

                list.replaceChildren(fragment);
                return;
            }

            const visible = records.filter(function (item) {
                return matches(item) &&
                    (activeTab === "all" || !item.is_read);
            });
            const review = conflicts.filter(function (item) {
                return matches(item) &&
                    (activeTab === "all" || !item.is_read);
            });
            const total = visible.length + review.length;

            count.textContent = total + (
                total === 1 ? " Notification" : " Notifications"
            );

            const fragment = document.createDocumentFragment();

            if (!total) {
                fragment.appendChild(
                    node(
                        "div",
                        "nmtg-dd-v3-empty",
                        q
                            ? "No notifications match your search."
                            : "No upcoming delivery notifications."
                    )
                );
            }

            visible.forEach(function (item) {
                fragment.appendChild(
                    createNotification(item, false)
                );
            });

            if (review.length) {
                fragment.appendChild(
                    node(
                        "div",
                        "nmtg-dd-v3-section",
                        "Delivery Dates Need Verification"
                    )
                );

                review.forEach(function (item) {
                    fragment.appendChild(
                        createNotification(item, true)
                    );
                });
            }

            list.replaceChildren(fragment);
        }

        search.addEventListener("input", render);

        markAllButton.addEventListener("click", async function () {
            if (markAllButton.disabled) return;

            markAllButton.disabled = true;

            try {
                const response = await fetch(
                    "/api/dispatch-planning/notifications/mark-all-read",
                    {
                        method: "POST",
                        credentials: "same-origin",
                        headers: {
                            "Content-Type": "application/json"
                        },
                        body: "{}"
                    }
                );

                const result = await response.json();

                if (!response.ok || !result.success) {
                    throw Error(result.error || "Mark All failed");
                }

                await load();

                if (
                    window.ERP &&
                    typeof window.ERP.toast === "function"
                ) {
                    window.ERP.toast(
                        "Delivery notifications marked as read",
                        "success"
                    );
                }
            } catch (error) {
                console.error(
                    "[DD Notifications] Mark All failed:",
                    error
                );

                if (
                    window.ERP &&
                    typeof window.ERP.toast === "function"
                ) {
                    window.ERP.toast(
                        "Could not mark notifications as read",
                        "error"
                    );
                }
            } finally {
                markAllButton.disabled = false;
            }
        });

        function selectTab(value) {
            activeTab = value;
            all.classList.toggle("active", value === "all");
            unread.classList.toggle("active", value === "unread");
            reviewTab.classList.toggle("active", value === "review");
            all.setAttribute("aria-pressed", String(value === "all"));
            unread.setAttribute("aria-pressed", String(value === "unread"));
            reviewTab.setAttribute("aria-pressed", String(value === "review"));
            render();
        }

        all.addEventListener("click", function () {
            selectTab("all");
        });

        unread.addEventListener("click", function () {
            selectTab("unread");
        });

        reviewTab.addEventListener("click", function () {
            selectTab("review");
        });

        async function load() {
            const id = ++sequence;
            count.textContent = "Loading notifications...";
            list.replaceChildren();

            try {
                const response = await fetch(endpoint, {
                    credentials: "same-origin",
                    cache: "no-store"
                });

                if (!response.ok) {
                    throw Error("HTTP " + response.status);
                }

                const data = await response.json();

                if (!data.success) {
                    throw Error(
                        data.error || "Could not load notifications"
                    );
                }

                if (id !== sequence) return;

                records = Array.isArray(data.records)
                    ? data.records : [];

                conflicts = Array.isArray(data.date_conflicts)
                    ? data.date_conflicts : [];

                historicalReview = Array.isArray(data.historical_review)
                    ? data.historical_review : [];

                reviewTab.textContent =
                    "Review (" + historicalReview.length + ")";

                updateBadge(data.unread_count);

                records.sort(function (a, b) {
                    const difference =
                        Number(a.days_remaining) -
                        Number(b.days_remaining);

                    return difference ||
                        String(a.so_no || "").localeCompare(
                            String(b.so_no || "")
                        );
                });

                render();
            } catch (error) {
                if (id !== sequence) return;

                count.textContent = "Notifications unavailable";
                list.replaceChildren(
                    node("div", "nmtg-dd-v3-empty", error.message)
                );
            }
        }

        // This listener runs after the existing V1 panel
        // open/close listener on the same trigger.
        trigger.addEventListener("click", function () {
            if (!panel.hidden) {
                load();
            } else {
                ++sequence;
            }
        });

                // Initial refresh updates the badge without opening the drawer.
        load();

        const close = document.getElementById(
            "nmtg-dd-panel-close"
        );
        const overlay = document.getElementById(
            "nmtg-dd-panel-overlay"
        );

        if (close) {
            close.addEventListener("click", function () {
                ++sequence;
            });
        }

        if (overlay) {
            overlay.addEventListener("click", function () {
                ++sequence;
            });
        }

        document.addEventListener("keydown", function (event) {
            if (event.key === "Escape") ++sequence;
        });
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", initialize);
    } else {
        initialize();
    }
})();
// JMS_OEE_NOTIFICATIONS_REVIEW_DRAWER_V1
// Additive enhancement. Existing delivery notifications remain unchanged.
(function () {
    "use strict";

    const API = "/api/oee";
    const OPEN = new Set([
        "pending_review", "clarification_required",
        "approved_pending_reconciliation", "reconciliation_required"
    ]);

    function node(tag, text, style) {
        const el = document.createElement(tag);
        if (text !== undefined && text !== null) {
            el.textContent = String(text);
        }
        if (style) el.style.cssText = style;
        return el;
    }

    function errorText(error) {
        return String(error && error.message || error || "Request failed");
    }

    async function api(url, options) {
        const response = await fetch(url, Object.assign({
            credentials: "same-origin",
            cache: "no-store"
        }, options || {}));

        const data = await response.json();

        if (!response.ok || !data.success) {
            throw Error(data.error || "HTTP " + response.status);
        }

        return data;
    }

    function button(label, handler, danger) {
        const el = node("button", label,
            "border:1px solid " + (danger ? "#dc2626" : "#cbd5e1") +
            ";background:#fff;color:" + (danger ? "#b91c1c" : "#1e4268") +
            ";padding:9px 12px;border-radius:6px;cursor:pointer;font:inherit;"
        );

        el.type = "button";
        el.addEventListener("click", handler);
        return el;
    }

    function init() {
        const panel = document.getElementById("nmtg-dd-panel");
        const tabs = panel && panel.querySelector(".nmtg-dd-v3-tabs");
        const wrapper = panel && panel.querySelector(".nmtg-dd-v3-wrapper");

        if (!tabs || !wrapper ||
            document.getElementById("jms-oee-reviews-tab")) return;

        const originalTabs = Array.from(tabs.querySelectorAll("button"));

        const originalParts = [
            ".nmtg-dd-v3-search",
            ".nmtg-dd-v3-count",
            ".nmtg-dd-v3-list"
        ].map(s => wrapper.querySelector(s)).filter(Boolean);

        const tab = node("button", "OEE Reviews (0)");
        tab.id = "jms-oee-reviews-tab";
        tab.type = "button";
        tab.setAttribute("aria-pressed", "false");
        tabs.appendChild(tab);

        const page = node("div");
        page.id = "jms-oee-reviews-page";
        page.hidden = true;
        wrapper.appendChild(page);

        let reviews = [];
        let showAll = false;
        let active = false;
        let overlay = null;
        let drawer = null;
        let selected = 0;
        let sequence = 0;

        function toggle(enable) {
            active = enable;

            originalParts.forEach(el => {
                el.hidden = enable;
                if (enable) {
                    el.style.setProperty("display", "none", "important");
                } else {
                    el.style.removeProperty("display");
                }
            });

            page.hidden = !enable;
            tab.classList.toggle("active", enable);
            tab.setAttribute("aria-pressed", String(enable));

            if (enable) {
                originalTabs.forEach(t => {
                    t.classList.remove("active");
                    t.setAttribute("aria-pressed", "false");
                });
            }
        }

        originalTabs.forEach(t => {
            t.addEventListener("click", () => toggle(false));
        });

        tab.addEventListener("click", () => {
            toggle(true);
            loadReviews();
        });

        function renderList() {
            const pending = reviews.filter(r => OPEN.has(r.status));
            tab.textContent = "OEE Reviews (" + pending.length + ")";

            if (!active) return;

            page.replaceChildren();

            const top = node("div", null,
                "display:flex;justify-content:space-between;" +
                "align-items:center;padding:12px 0;gap:10px;"
            );

            top.appendChild(node("strong",
                showAll ? "All OEE Correction Requests" :
                          "Open OEE Correction Requests"
            ));

            top.appendChild(button(
                showAll ? "Show open" : "Show all",
                () => {
                    showAll = !showAll;
                    renderList();
                }
            ));

            page.appendChild(top);

            const items = showAll ? reviews : pending;

            if (!items.length) {
                page.appendChild(node("div",
                    "No OEE correction requests to review.",
                    "padding:28px 8px;color:#64748b;text-align:center;"
                ));
                return;
            }

            items.forEach(r => {
                const item = node("button", null,
                    "display:block;width:100%;text-align:left;" +
                    "border:1px solid #e2e8f0;background:#fff;" +
                    "border-radius:8px;padding:12px;margin-bottom:10px;" +
                    "cursor:pointer;font:inherit;color:inherit;"
                );

                item.type = "button";

                item.appendChild(node("strong",
                    "#" + r.id + "  ·  JC " + (r.job_card_no || "-"),
                    "display:block;font-size:13px;"
                ));

                item.appendChild(node("div",
                    r.process_name || "-",
                    "font-size:12px;color:#64748b;margin-top:3px;"
                ));

                const changes = Array.isArray(r.changed_fields)
                    ? r.changed_fields : [];

                item.appendChild(node("div",
                    changes.map(c =>
                        c.field + ": " + String(c.old ?? "-") +
                        " → " + String(c.new ?? "-")
                    ).join("; ") || "View correction details",
                    "font-size:12px;margin-top:6px;"
                ));

                item.appendChild(node("div",
                    (r.status || "").replace(/_/g, " ") +
                    "  ·  " + (r.requester_name || ""),
                    "font-size:11px;color:#9a6700;margin-top:6px;" +
                    "text-transform:capitalize;"
                ));

                item.addEventListener("click", () => openReview(r.id));
                page.appendChild(item);
            });
        }

        async function loadReviews() {
            const token = ++sequence;

            if (active) {
                page.replaceChildren(node("div",
                    "Loading OEE requests...",
                    "padding:18px;color:#64748b;"
                ));
            }

            try {
                const data = await api(API + "/correction-requests");
                if (token !== sequence) return;

                reviews = Array.isArray(data.items) ? data.items : [];
                renderList();
            } catch (error) {
                if (token !== sequence) return;

                if (active) {
                    page.replaceChildren(node("div",
                        "OEE requests unavailable: " + errorText(error),
                        "padding:14px;color:#b91c1c;"
                    ));
                }
            }
        }

        function closeReview() {
            selected = 0;

            if (overlay) overlay.remove();
            if (drawer) drawer.remove();

            overlay = null;
            drawer = null;
        }

        document.addEventListener("keydown", event => {
            if (event.key === "Escape" && drawer) {
                event.stopPropagation();
                closeReview();
            }
        });

        async function openReview(id) {
            closeReview();
            selected = Number(id);

            overlay = node("div", null,
                "position:fixed;inset:0;background:rgba(15,23,42,.45);" +
                "z-index:2147483000;"
            );

            overlay.addEventListener("click", closeReview);

            drawer = node("aside", null,
                "position:fixed;right:0;top:0;width:min(660px,100vw);" +
                "height:100dvh;background:#fff;" +
                "box-shadow:-15px 0 35px rgba(15,23,42,.2);" +
                "z-index:2147483001;overflow-y:auto;padding:22px;" +
                "box-sizing:border-box;font-family:inherit;color:#1e293b;"
            );

            drawer.setAttribute("role", "dialog");
            drawer.setAttribute("aria-modal", "true");
            drawer.setAttribute("aria-label", "OEE correction review details");

            const header = node("div", null,
                "display:flex;align-items:center;" +
                "justify-content:space-between;gap:12px;"
            );

            header.appendChild(node("h3",
                "OEE Correction Review #" + id,
                "margin:0;font-size:19px;"
            ));

            header.appendChild(button("Close", closeReview));
            drawer.appendChild(header);

            drawer.appendChild(node("div",
                "Loading review details...",
                "padding:24px 0;color:#64748b;"
            ));

            document.body.append(overlay, drawer);

            try {
                const details = await api(
                    API + "/correction-review/detail?request_id=" +
                    encodeURIComponent(id)
                );

                if (selected === Number(id) && drawer) {
                    renderDetail(details);
                }
            } catch (error) {
                if (selected === Number(id) && drawer) {
                    drawer.appendChild(node("p",
                        errorText(error), "color:#b91c1c;"
                    ));
                }
            }
        }

        function section(title) {
            return node("h4", title,
                "font-size:13px;text-transform:uppercase;" +
                "letter-spacing:.04em;color:#475569;" +
                "border-bottom:1px solid #e2e8f0;" +
                "padding-bottom:7px;margin:22px 0 12px;"
            );
        }

        function infoRow(label, value) {
            const row = node("div", null,
                "display:flex;gap:12px;justify-content:space-between;" +
                "padding:6px 0;font-size:13px;"
            );

            row.appendChild(node("span", label, "color:#64748b;"));
            row.appendChild(node("span",
                value == null ? "-" : value,
                "font-weight:600;text-align:right;max-width:65%;" +
                "overflow-wrap:anywhere;"
            ));

            return row;
        }

        function renderDetail(payload) {
            const request = payload.request || {};
            const events = Array.isArray(payload.events)
                ? payload.events : [];

            drawer.replaceChildren();

            const header = node("div", null,
                "display:flex;align-items:center;" +
                "justify-content:space-between;gap:8px;"
            );

            header.appendChild(node("h3",
                "OEE Correction #" + request.id,
                "margin:0;font-size:18px;"
            ));

            header.appendChild(button("Close", closeReview));
            drawer.appendChild(header);

            drawer.appendChild(node("p",
                (request.status || "").replace(/_/g, " ").toUpperCase(),
                "color:#92400e;font-size:12px;font-weight:700;"
            ));

            drawer.appendChild(section("Request details"));

            drawer.appendChild(infoRow("Job Card", request.job_card_no));
            drawer.appendChild(infoRow("OEE Entry ID", request.oee_entry_id));
            drawer.appendChild(infoRow("Process", request.process_name));
            drawer.appendChild(infoRow("Requested by", request.requester_name));
            drawer.appendChild(infoRow("Submitted", request.created_at));
            drawer.appendChild(infoRow("Reason", request.request_reason));

            drawer.appendChild(section("Requested changes"));

            const changes = Array.isArray(request.changed_fields)
                ? request.changed_fields : [];

            changes.forEach(c => {
                drawer.appendChild(infoRow(
                    c.field,
                    String(c.old ?? "-") + " → " + String(c.new ?? "-")
                ));
            });

            drawer.appendChild(section("Validation warnings"));

            const warnings = Array.isArray(request.warnings)
                ? request.warnings : [];

            warnings.forEach(w => {
                drawer.appendChild(node("div",
                    (w.code || "WARNING") + ": " + (w.message || ""),
                    "font-size:12px;color:#92400e;background:#fffbeb;" +
                    "padding:9px 12px;border-radius:5px;margin:6px 0;"
                ));
            });

            drawer.appendChild(section("Audit history"));

            if (!events.length) {
                drawer.appendChild(node("div",
                    "No audit events recorded.",
                    "color:#64748b;font-size:12px;"
                ));
            }

            events.forEach(ev => {
                drawer.appendChild(node("div",
                    (ev.created_at || "") + " · " +
                    ev.action + " · " + ev.actor_name,
                    "font-weight:600;font-size:12px;margin-top:10px;"
                ));

                if (ev.note) {
                    drawer.appendChild(node("div", ev.note,
                        "color:#64748b;font-size:12px;margin:4px 0 9px;"
                    ));
                }
            });

            drawer.appendChild(section("Reviewer decision"));

            drawer.appendChild(node("p",
                "Approval does not apply production quantities. " +
                "Approved requests remain pending reconciliation.",
                "font-size:12px;color:#64748b;"
            ));

            const note = node("textarea", null,
                "display:block;width:100%;box-sizing:border-box;" +
                "min-height:75px;border:1px solid #cbd5e1;" +
                "border-radius:6px;padding:10px;font:inherit;" +
                "font-size:13px;resize:vertical;"
            );

            note.placeholder =
                "Enter decision or clarification (minimum 8 characters)";

            drawer.appendChild(note);

            const actions = node("div", null,
                "display:flex;flex-wrap:wrap;gap:8px;margin-top:12px;"
            );

            drawer.appendChild(actions);

            const message = node("div", "",
                "font-size:12px;margin-top:8px;"
            );

            drawer.appendChild(message);

            async function submit(action) {
                const value = note.value.trim();

                if (value.length < 8) {
                    message.textContent =
                        "A note of at least 8 characters is required.";
                    return;
                }

                const uri = action === "response"
                    ? "/correction-review/clarification-response"
                    : "/correction-review/decision";

                actions.querySelectorAll("button").forEach(b => {
                    b.disabled = true;
                });

                try {
                    await api(API + uri, {
                        method: "POST",
                        headers: {
                            "Content-Type": "application/json"
                        },
                        body: JSON.stringify(
                            action === "response"
                                ? { request_id: request.id, note: value }
                                : {
                                    request_id: request.id,
                                    action: action,
                                    note: value
                                }
                        )
                    });

                    await loadReviews();
                    await openReview(request.id);
                } catch (error) {
                    message.textContent = errorText(error);
                    message.style.color = "#b91c1c";

                    actions.querySelectorAll("button").forEach(b => {
                        b.disabled = false;
                    });
                }
            }

            if (request.status === "pending_review" &&
                payload.can_review) {

                // JMS_OEE_REVIEW_UI_PERMISSIONS_V2
                if (payload.can_approve === true) {
                    actions.appendChild(button(
                        "Approve for reconciliation",
                        () => submit("approve")
                    ));
                } else {
                    drawer.appendChild(node(
                        "p",
                        "Approval requires a different authorized reviewer.",
                        "font-size:12px;color:#92400e;"
                    ));
                }

                actions.appendChild(button(
                    "Request clarification",
                    () => submit("clarify")
                ));

                actions.appendChild(button(
                    "Reject",
                    () => submit("reject"),
                    true
                ));
            }

            if (request.status === "clarification_required" && payload.can_respond === true) {
                actions.appendChild(button(
                    "Submit clarification",
                    () => submit("response")
                ));
            }

            if (request.status !== "pending_review" &&
                request.status !== "clarification_required") {
                note.hidden = true;
            }

            if (!actions.childElementCount) {
                message.textContent =
                    "No review action is available for this status or account.";
            }
        }

        // Existing Delivery Notifications code is not replaced.
        const trigger = document.getElementById(
            "erp-sidebar-notification-btn"
        );

        if (trigger) {
            trigger.addEventListener("click", () => {
                if (!panel.hidden) loadReviews();
            });
        }

        loadReviews();
    }

    if (document.readyState === "complete") {
        init();
    } else {
        window.addEventListener("load", init, { once: true });
    }
})();


// JMS_OEE_APPLIED_REVIEW_UI_V1
// Independent post-save review tab. Existing notifications untouched.
(function () {
    "use strict";

    const BASE = "/api/oee";

    function node(tag, content, css) {
        const e = document.createElement(tag);
        if (content !== undefined && content !== null) {
            e.textContent = String(content);
        }
        if (css) e.style.cssText = css;
        return e;
    }

    function btn(label, handler) {
        const b = node(
            "button", label,
            "padding:8px 12px;border:1px solid #cbd5e1;" +
            "background:#fff;border-radius:6px;cursor:pointer;" +
            "font:inherit;font-size:12px;"
        );
        b.type = "button";
        b.addEventListener("click", handler);
        return b;
    }

    function alertUser(message, kind) {
        if (window.ERP && typeof window.ERP.toast === "function") {
            window.ERP.toast(message, kind || "info");
        }
    }

    async function getJSON(url, options) {
        const response = await fetch(url, Object.assign({
            credentials: "same-origin",
            cache: "no-store"
        }, options || {}));

        const data = await response.json();

        if (!response.ok || !data.success) {
            throw Error(data.error || "Request failed.");
        }

        return data;
    }

    function init() {
        const panel = document.getElementById("nmtg-dd-panel");
        const tabs = panel && panel.querySelector(".nmtg-dd-v3-tabs");
        const wrapper = panel && panel.querySelector(".nmtg-dd-v3-wrapper");

        if (!panel || !tabs || !wrapper ||
            document.getElementById("jms-applied-reviews-tab")) {
            return;
        }

        const originalParts = [
            ".nmtg-dd-v3-search",
            ".nmtg-dd-v3-count",
            ".nmtg-dd-v3-list"
        ].map(x => wrapper.querySelector(x)).filter(Boolean);

        const originalOeePage =
            document.getElementById("jms-oee-reviews-page");

        const tab = node("button", "Applied OEE Reviews (0)");
        tab.id = "jms-applied-reviews-tab";
        tab.type = "button";
        tab.setAttribute("aria-pressed", "false");
        tabs.appendChild(tab);

        const page = node("div");
        page.id = "jms-applied-reviews-page";
        page.hidden = true;
        wrapper.appendChild(page);

        let active = false;
        let rows = [];
        let pending = 0;
        let showAll = false;
        let sequence = 0;
        let overlay = null;
        let drawer = null;

        function closeDetails() {
            if (drawer) drawer.remove();
            if (overlay) overlay.remove();
            drawer = null;
            overlay = null;
        }

        function renderList() {
            if (!active) return;

            page.replaceChildren();

            const header = node(
                "div", null,
                "display:flex;align-items:center;" +
                "justify-content:space-between;padding:12px 4px;"
            );

            header.appendChild(
                node("strong",
                    showAll ? "All Applied OEE Reviews" :
                              "Pending Applied OEE Reviews"
                )
            );

            header.appendChild(btn(
                showAll ? "Show pending" : "Show all",
                () => {
                    showAll = !showAll;
                    renderList();
                }
            ));

            page.appendChild(header);

            const visible = rows.filter(r =>
                showAll || r.review_status === "pending_review"
            );

            if (!visible.length) {
                page.appendChild(node(
                    "p",
                    "No applied OEE reviews in this view.",
                    "padding:16px;color:#64748b;font-size:12px;"
                ));
                return;
            }

            visible.forEach(r => {
                const item = btn(
                    "Review #" + r.id + " | JC " + r.job_card_no,
                    () => openDetails(r.id)
                );

                item.style.cssText =
                    "display:block;width:100%;text-align:left;" +
                    "padding:12px;margin:5px 0;" +
                    "border:1px solid #e2e8f0;" +
                    "background:#fff;border-radius:7px;" +
                    "cursor:pointer;font:inherit;";

                item.appendChild(node(
                    "div",
                    r.process_name,
                    "font-size:12px;color:#475569;margin-top:5px;"
                ));

                item.appendChild(node(
                    "div",
                    "Status: " + r.review_status +
                    " | Saved by: " + r.saved_by_name,
                    "font-size:11px;color:#64748b;margin-top:5px;"
                ));

                const fields = Object.keys(r.changes_json || {});

                item.appendChild(node(
                    "div",
                    "Changed: " + fields.join(", "),
                    "font-size:11px;color:#64748b;margin-top:5px;"
                ));

                page.appendChild(item);
            });
        }

        async function refresh() {
            const request = ++sequence;

            try {
                const data = await getJSON(
                    BASE + "/applied-edit-reviews"
                );

                if (request !== sequence) return;

                rows = Array.isArray(data.reviews) ? data.reviews : [];
                pending = Number(data.pending_count || 0);

                tab.hidden = false;
                tab.textContent =
                    "Applied OEE Reviews (" + pending + ")";

                renderList();
            } catch (err) {
                if (request !== sequence) return;

                if (active) {
                    page.replaceChildren(node(
                        "p",
                        String(err.message || err),
                        "padding:12px;color:#b91c1c;"
                    ));
                }
            }
        }

        async function openDetails(id) {
            closeDetails();

            let data;

            try {
                data = await getJSON(
                    BASE + "/applied-edit-review/detail?review_id=" +
                    encodeURIComponent(id)
                );
            } catch (err) {
                alertUser(String(err.message || err), "error");
                return;
            }

            const r = data.review;
            if (!r) return;

            overlay = node(
                "div", null,
                "position:fixed;inset:0;background:rgba(15,23,42,.3);" +
                "z-index:2147482000;"
            );

            drawer = node(
                "aside", null,
                "position:fixed;right:0;top:0;bottom:0;" +
                "width:min(480px,96vw);background:#fff;" +
                "z-index:2147482001;" +
                "padding:20px;box-sizing:border-box;" +
                "overflow-y:auto;box-shadow:-8px 0 24px #0002;" +
                "font-family:inherit;color:#0f172a;"
            );

            drawer.setAttribute("role", "dialog");
            drawer.setAttribute("aria-modal", "true");
            drawer.setAttribute("aria-label", "Applied OEE Review Details");

            overlay.addEventListener("click", closeDetails);

            const header = node(
                "div", null,
                "display:flex;justify-content:space-between;" +
                "align-items:center;gap:10px;"
            );

            header.appendChild(
                node("strong", "Applied OEE Review #" + r.id)
            );
            header.appendChild(btn("Close", closeDetails));
            drawer.appendChild(header);

            drawer.appendChild(node(
                "p",
                "JC " + r.job_card_no + " | Entry #" + r.oee_entry_id,
                "font-size:13px;color:#475569;"
            ));

            drawer.appendChild(node(
                "p",
                r.process_name,
                "font-size:13px;"
            ));

            drawer.appendChild(node(
                "p",
                "Status: " + r.review_status +
                " | Saved by: " + r.saved_by_name,
                "font-size:12px;color:#475569;"
            ));

            drawer.appendChild(node(
                "p",
                "This correction is already applied. " +
                "Review decisions never reapply or reverse production quantities.",
                "font-size:12px;background:#f1f5f9;" +
                "padding:10px;border-radius:6px;"
            ));

            drawer.appendChild(
                node("h4", "Recorded changes")
            );

            const changes = r.changes_json || {};
            const fields = Object.keys(changes);

            if (!fields.length) {
                drawer.appendChild(
                    node("p", "No field changes recorded.")
                );
            }

            fields.forEach(field => {
                const v = changes[field] || {};

                const block = node(
                    "div", null,
                    "border-bottom:1px solid #e2e8f0;" +
                    "padding:9px 0;font-size:12px;"
                );

                block.appendChild(node(
                    "strong", field,
                    "display:block;margin-bottom:5px;"
                ));

                block.appendChild(node(
                    "div",
                    "Before: " + (v.before ?? ""),
                    "color:#64748b;overflow-wrap:anywhere;"
                ));

                block.appendChild(node(
                    "div",
                    "After: " + (v.after ?? ""),
                    "color:#0f172a;overflow-wrap:anywhere;"
                ));

                drawer.appendChild(block);
            });

            drawer.appendChild(
                node("h4", "Review history")
            );

            (data.events || []).forEach(ev => {
                drawer.appendChild(node(
                    "div",
                    ev.action + " | " + ev.actor_name +
                    " | " + ev.new_status +
                    (ev.note ? " | " + ev.note : ""),
                    "font-size:12px;padding:7px 0;" +
                    "border-bottom:1px solid #e2e8f0;"
                ));
            });

            if (data.can_approve || data.can_flag) {
                const note = node("textarea");
                note.rows = 3;
                note.maxLength = 500;
                note.placeholder =
                    "Reviewer note (8-500 characters)";
                note.style.cssText =
                    "width:100%;box-sizing:border-box;" +
                    "padding:9px;margin-top:16px;" +
                    "border:1px solid #cbd5e1;border-radius:6px;";

                drawer.appendChild(note);

                const message = node(
                    "div", null,
                    "font-size:12px;color:#b91c1c;margin-top:6px;"
                );
                drawer.appendChild(message);

                const actions = node(
                    "div", null,
                    "display:flex;gap:8px;margin-top:12px;"
                );
                drawer.appendChild(actions);

                async function decide(action) {
                    const comment = note.value.trim();

                    if (comment.length < 8 ||
                        comment.length > 500) {
                        message.textContent =
                            "Enter a reviewer note of 8-500 characters.";
                        return;
                    }

                    const buttons = actions.querySelectorAll("button");
                    buttons.forEach(b => b.disabled = true);
                    message.textContent = "";

                    try {
                        const result = await getJSON(
                            BASE + "/applied-edit-review/decision",
                            {
                                method: "POST",
                                headers: {
                                    "Content-Type": "application/json"
                                },
                                body: JSON.stringify({
                                    review_id: id,
                                    action: action,
                                    note: comment
                                })
                            }
                        );

                        if (result.production_changed !== false) {
                            throw Error(
                                "Review decision did not confirm quantity safety."
                            );
                        }

                        alertUser(
                            "Review #" + id +
                            " marked " + result.review_status + ".",
                            "success"
                        );

                        closeDetails();
                        await refresh();
                        await openDetails(id);

                    } catch (err) {
                        message.textContent =
                            String(err.message || err);
                        buttons.forEach(b => b.disabled = false);
                    }
                }

                if (data.can_approve) {
                    actions.appendChild(
                        btn("Approve", () => decide("approve"))
                    );
                }

                if (data.can_flag) {
                    actions.appendChild(
                        btn("Flag for Investigation",
                            () => decide("flag"))
                    );
                }
            } else if (r.review_status === "pending_review") {
                drawer.appendChild(node(
                    "p",
                    "A different authorized Admin or Plant Head " +
                    "must review this correction.",
                    "font-size:12px;color:#64748b;margin-top:16px;"
                ));
            }

            document.body.appendChild(overlay);
            document.body.appendChild(drawer);
        }

        tab.addEventListener("click", () => {
            active = true;

            originalParts.forEach(e => e.hidden = true);

            if (originalOeePage) {
                originalOeePage.hidden = true;
            }

            page.hidden = false;

            tabs.querySelectorAll("button").forEach(b => {
                b.classList.toggle("active", b === tab);
                b.setAttribute(
                    "aria-pressed",
                    b === tab ? "true" : "false"
                );
            });

            renderList();
            refresh();
        });

        tabs.addEventListener("click", event => {
            const clicked = event.target.closest("button");

            if (!clicked || clicked === tab) return;

            active = false;
            page.hidden = true;

            tab.classList.remove("active");
            tab.setAttribute("aria-pressed", "false");

            closeDetails();
        });

        const trigger = document.getElementById(
            "erp-sidebar-notification-btn"
        );

        if (trigger) {
            trigger.addEventListener("click", () => {
                if (!panel.hidden) refresh();
            });
        }

        refresh();
    }

    if (document.readyState === "complete") {
        init();
    } else {
        window.addEventListener("load", init, { once: true });
    }
})();