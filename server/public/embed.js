/*
 * Route tracker embed.
 *  Map box for one route:   <script src="https://HOST/embed.js" data-route="ROUTE_ID"></script>
 *  Homepage code box:       <script src="https://HOST/embed.js" data-mode="code-box"></script>
 * The code box asks for the customer's tracker code, calls POST /api/lookup, and opens that
 * customer's live map inline, with a full-screen link and a close button.
 */
(function () {
  var script = document.currentScript;
  if (!script) return;
  var origin = new URL(script.src, document.baseURI).origin;
  var height = script.getAttribute("data-height") || "420px";
  var title = script.getAttribute("data-title") || "Live delivery route";

  function frame(src) {
    var iframe = document.createElement("iframe");
    iframe.src = src;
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
    return iframe;
  }

  if (script.getAttribute("data-mode") === "code-box") {
    codeBox();
    return;
  }

  var route = script.getAttribute("data-route");
  if (!route) {
    console.warn("route-map embed: set data-route (or data-mode=\"code-box\") on the script tag");
    return;
  }
  var iframe = frame(origin + "/embed/" + encodeURIComponent(route));
  iframe.className = script.getAttribute("data-class") || "route-map-embed";
  script.parentNode.insertBefore(iframe, script);

  function codeBox() {
    var box = document.createElement("div");
    box.className = script.getAttribute("data-class") || "route-tracker-code-box";
    box.style.cssText = "font:inherit;max-width:100%";
    var form = document.createElement("form");
    form.style.cssText = "display:flex;gap:8px;flex-wrap:wrap;align-items:center";
    var input = document.createElement("input");
    input.type = "text";
    input.autocomplete = "off";
    input.spellcheck = false;
    input.placeholder = script.getAttribute("data-placeholder") || "Tracking code, e.g. JD33431CAT";
    input.setAttribute("aria-label", "Tracking code");
    input.style.cssText = "flex:1 1 220px;padding:10px 12px;border:1px solid #9aa5b1;border-radius:8px;font:inherit;text-transform:uppercase";
    var button = document.createElement("button");
    button.type = "submit";
    button.textContent = script.getAttribute("data-button") || "Track";
    button.style.cssText = "padding:10px 16px;border:0;border-radius:8px;background:#1f6feb;color:#fff;font:inherit;cursor:pointer";
    var msg = document.createElement("div");
    msg.setAttribute("role", "status");
    msg.style.cssText = "margin-top:6px;font-size:0.9em;min-height:1.2em";
    var panel = document.createElement("div");
    panel.hidden = true;
    panel.style.cssText = "margin-top:10px";
    var bar = document.createElement("div");
    bar.style.cssText = "display:flex;justify-content:flex-end;gap:12px;margin-bottom:6px;font-size:0.9em";
    var full = document.createElement("a");
    full.textContent = "Open full screen";
    full.target = "_blank";
    full.rel = "noopener";
    var close = document.createElement("button");
    close.type = "button";
    close.textContent = "Close";
    close.style.cssText = "border:0;background:none;color:inherit;text-decoration:underline;cursor:pointer;font:inherit";
    bar.appendChild(full);
    bar.appendChild(close);
    panel.appendChild(bar);
    form.appendChild(input);
    form.appendChild(button);
    box.appendChild(form);
    box.appendChild(msg);
    box.appendChild(panel);
    script.parentNode.insertBefore(box, script);

    close.addEventListener("click", function () {
      panel.hidden = true;
      var old = panel.querySelector("iframe");
      if (old) panel.removeChild(old);
      msg.textContent = "";
      input.focus();
    });

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var code = input.value.replace(/[\s-]+/g, "");
      if (!code) return;
      button.disabled = true;
      msg.textContent = "Looking up your delivery...";
      fetch(origin + "/api/lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: code })
      })
        .then(function (res) {
          return res.json().then(function (data) { return { status: res.status, data: data }; });
        })
        .then(function (r) {
          if (r.status === 429) {
            msg.textContent = "Too many tries. Please wait a few minutes and try again.";
            return;
          }
          if (r.status !== 200 || !r.data.embedUrl) {
            msg.textContent = "We could not find that code. Check the code in your text message and try again.";
            return;
          }
          msg.textContent = "";
          var old = panel.querySelector("iframe");
          if (old) panel.removeChild(old);
          var f = frame(r.data.embedUrl);
          f.loading = "eager";
          panel.appendChild(f);
          full.href = r.data.fullUrl || r.data.embedUrl;
          panel.hidden = false;
        })
        .catch(function () {
          msg.textContent = "Could not reach the tracker. Please try again.";
        })
        .then(function () {
          button.disabled = false;
        });
    });
  }
})();
