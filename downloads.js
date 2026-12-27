/*
 * Live release information for the Terminal pages: the latest version of
 * Chatty, chatcli-plugin and ChatCLI, and a download button that downloads
 * the Chatty installer for the visitor's system.
 *
 * The pages carry plain links that work without this script: each installer
 * has a direct link, and the button starts as the macOS one. The script only improves them, and stays a silent no-op when
 * a lookup fails, when no release exists yet, or when the markup changes.
 * Lookups go to the public GitHub and npm APIs and are kept for half an hour
 * in sessionStorage, so browsing the docs does not spend the visitor's
 * anonymous rate limit.
 */
(function () {
  "use strict";

  var TTL = 30 * 60 * 1000;
  var SOURCES = {
    chatty: "https://api.github.com/repos/diillson/chatty/releases/latest",
    chatcli: "https://api.github.com/repos/diillson/chatcli/releases/latest",
    plugin: "https://registry.npmjs.org/chatcli-plugin/latest"
  };
  var TEXT = {
    en: {
      download: "Download Chatty {v}for {os}",
      mac_arm64: "macOS (Apple Silicon)",
      mac_x64: "macOS (Intel)",
      win: "Windows",
      deb: "Linux (.deb)",
      rpm: "Linux (.rpm)",
      appimage: "Linux (AppImage)"
    },
    pt: {
      download: "Baixar o Chatty {v}para {os}",
      mac_arm64: "macOS (Apple Silicon)",
      mac_x64: "macOS (Intel)",
      win: "Windows",
      deb: "Linux (.deb)",
      rpm: "Linux (.rpm)",
      appimage: "Linux (AppImage)"
    }
  };

  function lang() {
    return location.pathname.indexOf("/pt/") === 0 || location.pathname === "/pt" ? "pt" : "en";
  }

  var lookups = {};
  function lookup(name) {
    if (lookups[name]) return lookups[name];
    var key = "cc-release:" + name;
    try {
      var cached = JSON.parse(sessionStorage.getItem(key) || "null");
      if (cached && Date.now() - cached.at < TTL) {
        lookups[name] = Promise.resolve(cached.data);
        return lookups[name];
      }
    } catch (e) {}
    lookups[name] = fetch(SOURCES[name], { headers: { Accept: "application/json" } })
      .then(function (res) {
        return res.ok ? res.json() : null;
      })
      .then(function (json) {
        if (!json) return null;
        var data =
          name === "plugin"
            ? { version: String(json.version || "") }
            : { version: String(json.tag_name || "").replace(/^v/, "") };
        if (!data.version) return null;
        try {
          sessionStorage.setItem(key, JSON.stringify({ at: Date.now(), data: data }));
        } catch (e) {}
        return data;
      })
      .catch(function () {
        return null;
      });
    return lookups[name];
  }

  // The system the page is read on. Browsers on Apple Silicon still call the
  // processor "Intel", so the graphics chip is asked when nothing better is.
  var systemPromise = null;
  function system() {
    if (systemPromise) return systemPromise;
    var ua = navigator.userAgent || "";
    var platform = (navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || "";
    var os = /Win/i.test(platform) ? "win" : /Mac/i.test(platform) ? "mac" : /Linux|X11/i.test(platform) && !/Android/i.test(ua) ? "linux" : "";
    if (/iPhone|iPad|Android/i.test(ua) || (os === "mac" && navigator.maxTouchPoints > 1)) os = "";
    if (os !== "mac") {
      systemPromise = Promise.resolve({ os: os, arch: "x64" });
      return systemPromise;
    }
    var fromGpu = function () {
      try {
        var gl = document.createElement("canvas").getContext("webgl");
        var info = gl && gl.getExtension("WEBGL_debug_renderer_info");
        var renderer = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "";
        return /Intel|AMD|Radeon|NVIDIA/i.test(renderer) ? "x64" : "arm64";
      } catch (e) {
        return "arm64";
      }
    };
    var hints = navigator.userAgentData && navigator.userAgentData.getHighEntropyValues;
    systemPromise = hints
      ? navigator.userAgentData
          .getHighEntropyValues(["architecture"])
          .then(function (v) {
            return { os: "mac", arch: v.architecture === "arm" ? "arm64" : v.architecture === "x86" ? "x64" : fromGpu() };
          })
          .catch(function () {
            return { os: "mac", arch: fromGpu() };
          })
      : Promise.resolve({ os: "mac", arch: fromGpu() });
    return systemPromise;
  }

  // The installers keep one name across releases, so the link to the latest
  // release downloads the file itself.
  var BASE = "https://github.com/diillson/chatty/releases/latest/download/";
  var FILES = {
    mac_arm64: "Chatty-mac-arm64.dmg",
    mac_x64: "Chatty-mac-x64.dmg",
    win: "Chatty-windows-setup.exe",
    deb: "Chatty-linux-x64.deb",
    rpm: "Chatty-linux-x64.rpm",
    appimage: "Chatty-linux-x64.AppImage"
  };

  function pick(sys) {
    if (sys.os === "mac") return "mac_" + sys.arch;
    if (sys.os === "win") return "win";
    if (sys.os !== "linux") return null;
    var ua = navigator.userAgent || "";
    return /Ubuntu|Debian|Mint/i.test(ua) ? "deb" : /Fedora|Red Hat|CentOS/i.test(ua) ? "rpm" : "appimage";
  }

  function setText(el, text) {
    if (el && el.textContent !== text) el.textContent = text;
  }

  function apply() {
    var versions = document.querySelectorAll("[data-cc-version]");
    Array.prototype.forEach.call(versions, function (el) {
      var name = el.getAttribute("data-cc-version");
      if (!SOURCES[name]) return;
      lookup(name).then(function (data) {
        if (data) setText(el, "v" + data.version);
      });
    });

    var buttons = document.querySelectorAll("a[data-cc-download='chatty']");
    if (buttons.length === 0) return;
    Promise.all([lookup("chatty"), system()]).then(function (r) {
      var release = r[0];
      var kind = pick(r[1]);
      // A phone, a tablet, an unknown system: the page's own link stays.
      if (!kind) return;
      var words = TEXT[lang()];
      var label = words.download.replace("{v}", release ? release.version + " " : "").replace("{os}", words[kind]);
      Array.prototype.forEach.call(buttons, function (a) {
        if (a.getAttribute("href") !== BASE + FILES[kind]) a.setAttribute("href", BASE + FILES[kind]);
        setText(a, label);
      });
      var rows = document.querySelectorAll("[data-cc-file]");
      Array.prototype.forEach.call(rows, function (el) {
        var mine = el.getAttribute("data-cc-file") === kind;
        if (el.classList.contains("cc-file-mine") !== mine) el.classList.toggle("cc-file-mine", mine);
      });
    });
  }

  var scheduled = false;
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    setTimeout(function () {
      scheduled = false;
      try {
        apply();
      } catch (e) {}
    }, 150);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", schedule);
  } else {
    schedule();
  }
  new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true });
})();
