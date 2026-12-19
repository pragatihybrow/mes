frappe.pages["mes"].on_page_load = function (wrapper) {
  frappe.ui.make_app_page({
    parent: wrapper,
    title: "MES",
    single_column: true,
  });

  const $wrapper = $(wrapper);

  // The JMS shell has its own header and sidebar, so hide the desk chrome.
  $wrapper.find(".page-head").hide();
  $wrapper.find(".page-body").css({ margin: 0, padding: 0 });
  $("body").addClass("mes-fullscreen");

  const $frame = $("<iframe>", {
    src: "/mes-app",
    title: "NMTG MES",
    style: "width:100%;border:0;display:block;background:#f5f6f8;",
  });

  $wrapper.find(".layout-main-section").empty().css({ padding: 0 }).append($frame);

  function fit() {
    $frame.css("height", $(window).height() + "px");
  }
  fit();
  $(window).on("resize.mes", fit);
};

frappe.pages["mes"].on_page_hide = function () {
  $("body").removeClass("mes-fullscreen");
  $(window).off("resize.mes");
};
