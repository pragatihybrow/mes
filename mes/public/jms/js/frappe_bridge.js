/*
 * JMS -> Frappe fetch bridge.
 *
 * Legacy JMS JavaScript calls paths like /api/bom/stats. Frappe owns /api/,
 * so this rewrites those calls to the ported dispatcher and unwraps Frappe's
 * {"message": ...} envelope. Page code runs unchanged.
 *
 * Load this BEFORE any page script.
 */
(function () {
  "use strict";

  if (window.__jmsBridgeInstalled) return;
  window.__jmsBridgeInstalled = true;

  var BRIDGE = "/api/method/mes.api.jms";
  var origFetch = window.fetch ? window.fetch.bind(window) : null;

  function csrfToken() {
    var el = document.querySelector('meta[name="csrf-token"]');
    if (el && el.content) return el.content;
    var app = document.getElementById("jms-root");
    if (app && app.dataset && app.dataset.csrfToken) return app.dataset.csrfToken;
    if (window.frappe && window.frappe.csrf_token) return window.frappe.csrf_token;
    return "";
  }

  function isLegacy(url) {
    if (!url) return false;
    var path = url;
    if (/^https?:\/\//i.test(url)) {
      try {
        var u = new URL(url);
        if (u.origin !== window.location.origin) return false;
        path = u.pathname;
      } catch (e) {
        return false;
      }
    }
    return path.indexOf("/api/") === 0 && path.indexOf("/api/method/") !== 0;
  }

  function bridgeUrl(url) {
    var u = new URL(url, window.location.origin);
    var target = new URL(BRIDGE, window.location.origin);
    target.searchParams.set("__path", u.pathname);
    u.searchParams.forEach(function (v, k) {
      target.searchParams.set(k, v);
    });
    return target.toString();
  }

  function unwrap(text) {
    try {
      var parsed = JSON.parse(text);
      if (parsed && Object.prototype.hasOwnProperty.call(parsed, "message")) {
        return JSON.stringify(parsed.message);
      }
    } catch (e) {
      /* not JSON, pass through */
    }
    return text;
  }

  /* ---- fetch ---- */
  if (origFetch) {
    window.fetch = function (input, init) {
      var url = typeof input === "string" ? input : (input && input.url);
      if (!isLegacy(url)) return origFetch(input, init);

      var opts = {};
      var k;
      if (init) for (k in init) if (Object.prototype.hasOwnProperty.call(init, k)) opts[k] = init[k];
      opts.credentials = "same-origin";

      var headers = {};
      if (init && init.headers) {
        if (init.headers.forEach) {
          init.headers.forEach(function (v, hk) { headers[hk] = v; });
        } else {
          for (k in init.headers) if (Object.prototype.hasOwnProperty.call(init.headers, k)) {
            headers[k] = init.headers[k];
          }
        }
      }
      headers["X-Frappe-CSRF-Token"] = csrfToken();
      opts.headers = headers;

      return origFetch(bridgeUrl(url), opts).then(function (res) {
        return res.text().then(function (text) {
          return new Response(unwrap(text), {
            status: res.status,
            statusText: res.statusText,
            headers: { "Content-Type": "application/json" },
          });
        });
      });
    };
  }

  /* ---- XMLHttpRequest ---- */
  var origOpen = XMLHttpRequest.prototype.open;
  var origSend = XMLHttpRequest.prototype.send;

  XMLHttpRequest.prototype.open = function (method, url) {
    this.__jmsLegacy = isLegacy(url);
    var finalUrl = this.__jmsLegacy ? bridgeUrl(url) : url;
    var rest = Array.prototype.slice.call(arguments, 2);
    return origOpen.apply(this, [method, finalUrl].concat(rest));
  };

  XMLHttpRequest.prototype.send = function (body) {
    if (this.__jmsLegacy) {
      try { this.setRequestHeader("X-Frappe-CSRF-Token", csrfToken()); } catch (e) {}
      var xhr = this;
      Object.defineProperty(xhr, "responseText", {
        configurable: true,
        get: function () {
          var raw = Object.getOwnPropertyDescriptor(
            XMLHttpRequest.prototype, "responseText"
          ).get.call(xhr);
          return unwrap(raw);
        },
      });
    }
    return origSend.apply(this, arguments);
  };
})();
