(function () {
  var script = document.currentScript;
  if (!script) return;
  var route = script.getAttribute("data-route");
  if (!route) {
    console.warn("route-map embed: set data-route on the script tag");
    return;
  }
  var height = script.getAttribute("data-height") || "420px";
  var title = script.getAttribute("data-title") || "Live delivery route";
  var origin = new URL(script.src, document.baseURI).origin;
  var iframe = document.createElement("iframe");
  iframe.src = origin + "/embed/" + encodeURIComponent(route);
  iframe.title = title;
  iframe.loading = "lazy";
  iframe.setAttribute("allowfullscreen", "");
  iframe.style.cssText = [
    "display:block",
    "width:100%",
    "max-width:100%",
    "height:" + height,
    "border:0",
    "border-radius:12px",
    "background:#dbe4ea"
  ].join(";");
  iframe.className = script.getAttribute("data-class") || "route-map-embed";
  script.parentNode.insertBefore(iframe, script);
})();
