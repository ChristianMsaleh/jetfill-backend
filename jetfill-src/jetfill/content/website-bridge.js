/* JetFill website bridge
 * Injected only on the JetFill marketing site. Adds a hidden DOM marker with
 * the extension's runtime ID so the website JavaScript can detect that the
 * extension is installed and rewrite profile/dashboard links to point at the
 * extension's internal pages.
 */

(function () {
  "use strict";
  if (document.getElementById("jetfill-extension-installed")) return;

  function inject() {
    const marker = document.createElement("div");
    marker.id = "jetfill-extension-installed";
    marker.style.display = "none";
    marker.setAttribute("data-extension-id", chrome.runtime.id);
    try {
      marker.setAttribute("data-version", chrome.runtime.getManifest().version);
    } catch (e) {
      marker.setAttribute("data-version", "0");
    }
    (document.documentElement || document.body).appendChild(marker);
  }

  if (document.documentElement) {
    inject();
  } else {
    document.addEventListener("DOMContentLoaded", inject, { once: true });
  }
})();
