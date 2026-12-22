/*
 * Language-selector flags for the Mintlify chrome.
 *
 * Mintlify's current frontend ships a language→flag map but no longer renders
 * it (dead code in their bundle), so the selector shows bare language names.
 * This script decorates the selector with the flags again. It is deliberately
 * defensive: scoped to chrome containers only (never page content), resilient
 * to re-renders through a throttled MutationObserver, and a silent no-op if
 * Mintlify changes its markup.
 *
 * Whether a label is already decorated is read from its text every time, and
 * never remembered on the element: switching language keeps the same button
 * and only rewrites its text, so a remembered mark left the new label without
 * a flag until a reload.
 */
(function () {
  "use strict";

  // Matching is by language stem on the element's own text, because Mintlify
  // renders variant labels ("Brazilian Portuguese", "Português (Brasil)") and
  // may nest icons (e.g. the selected-item check) beside the label.
  function flagFor(label) {
    var t = label.toLowerCase();
    if (t.indexOf("portug") !== -1) return "🇧🇷";
    if (t.indexOf("english") !== -1) return "🇺🇸";
    return null;
  }

  // Only decorate inside chrome containers: the site header and floating
  // dropdown/popover portals. Never touch article/page content.
  var SCOPES = [
    "header",
    "[role='listbox']",
    "[role='menu']",
    "[data-radix-popper-content-wrapper]"
  ].join(",");

  // The label may be the element's own text or sit in a <p>/<span> inside
  // the menu item, depending on the Mintlify release.
  var LABELS = "button, [role='option'], [role='menuitem'], a, span, p";

  function decorate() {
    var candidates = [];
    try {
      var roots = document.querySelectorAll(SCOPES);
      for (var r = 0; r < roots.length; r++) {
        candidates.push(roots[r]);
        var inner = roots[r].querySelectorAll(LABELS);
        for (var k = 0; k < inner.length; k++) candidates.push(inner[k]);
      }
    } catch (_) {
      return;
    }
    for (var i = 0; i < candidates.length; i++) {
      var el = candidates[i];
      try {
        // Decorate the element's OWN text node, so labels sitting next to
        // nested icons (selected-item check, chevrons) still match.
        var textNode = null;
        for (var c = 0; c < el.childNodes.length; c++) {
          var n = el.childNodes[c];
          if (n.nodeType === 3 && n.data && n.data.trim().length > 1) {
            textNode = n;
            break;
          }
        }
        if (!textNode) continue;
        var label = textNode.data.replace(/\s+/g, " ").trim();
        var flag = flagFor(label);
        if (!flag || label.indexOf(flag) !== -1) continue;
        textNode.data = textNode.data.replace(label, flag + " " + label);
      } catch (_) {
        /* markup changed — degrade to plain labels */
      }
    }
  }

  var scheduled = false;
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    window.requestAnimationFrame(function () {
      scheduled = false;
      decorate();
    });
  }

  function start() {
    decorate();
    try {
      // characterData too: a language switch may only rewrite the label's
      // text node, which adds or removes nothing.
      new MutationObserver(schedule).observe(document.body, {
        childList: true,
        subtree: true,
        characterData: true
      });
    } catch (_) {
      /* no observer — first paint decoration only */
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();
