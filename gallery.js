/*
 * The plugin and theme gallery of the Terminal pages.
 *
 * A page marks where a list goes with <div data-cc-gallery="plugin"> or
 * <div data-cc-gallery="theme">, holding a short list that works without this
 * script. The script asks the public npm registry for the packages published
 * with the plugin and theme keywords, and draws them there with a search box,
 * an order and a button that copies the install command.
 *
 * What npm returns was written by the packages' authors: it is only ever put
 * on the page as text, links are kept only when they are https, and the
 * maintainers' e-mail addresses are dropped before anything is stored. The
 * result is kept for half an hour in sessionStorage. When the lookup fails the
 * page's own list stays.
 */
(function () {
  "use strict";

  var TTL = 30 * 60 * 1000;
  var CACHE_KEY = "cc-gallery:v1";
  var SEARCH = "https://registry.npmjs.org/-/v1/search?size=250&text=keywords:";
  var KEYWORDS = {
    plugin: ["chatty-plugin", "hyper-plugin"],
    theme: ["chatty-theme", "hyper-theme"]
  };
  // Published with the theme keyword only, although they add to the window.
  var ARE_PLUGINS = { "hyper-statusline": true, "hyper-statusline-extended": true };
  var BUILTIN = "chatcli-plugin";
  var PAGE = 24;

  var TEXT = {
    en: {
      search: "Search {n} {kind}",
      plugin: "plugins",
      theme: "themes",
      sort: "Order",
      downloads: "Most downloaded",
      updated: "Recently updated",
      name: "Name",
      shown: "{a} of {b}",
      none: "Nothing matches that search.",
      more: "Show more",
      by: "by {who}",
      monthly: "{n} downloads a month",
      copy: "Copy command",
      copied: "Copied",
      source: "Source",
      builtin: "Comes with Chatty",
      forChatty: "Made for Chatty"
    },
    pt: {
      search: "Buscar em {n} {kind}",
      plugin: "plugins",
      theme: "temas",
      sort: "Ordem",
      downloads: "Mais baixados",
      updated: "Atualizados há pouco",
      name: "Nome",
      shown: "{a} de {b}",
      none: "Nada corresponde a essa busca.",
      more: "Mostrar mais",
      by: "por {who}",
      monthly: "{n} downloads por mês",
      copy: "Copiar comando",
      copied: "Copiado",
      source: "Código",
      builtin: "Já vem no Chatty",
      forChatty: "Feito para o Chatty"
    }
  };

  function lang() {
    return location.pathname.indexOf("/pt/") === 0 || location.pathname === "/pt" ? "pt" : "en";
  }

  function fill(text, values) {
    return text.replace(/\{(\w+)\}/g, function (_, key) {
      return values[key] === undefined ? "" : String(values[key]);
    });
  }

  function httpsLink(value) {
    var url = String(value || "")
      .replace(/^git\+/, "")
      .replace(/^git:\/\//, "https://")
      .replace(/\.git$/, "");
    return /^https:\/\/[^\s"'<>]+$/.test(url) ? url : "";
  }

  function kindOf(name, keywords, description) {
    var has = function (k) {
      return keywords.indexOf(k) !== -1;
    };
    var plugin = has("hyper-plugin") || has("chatty-plugin");
    var theme = has("hyper-theme") || has("chatty-theme");
    if (ARE_PLUGINS[name]) return "plugin";
    if (plugin && theme) return /theme|colou?rs/i.test(name + " " + description) ? "theme" : "plugin";
    return theme ? "theme" : "plugin";
  }

  function trim(object) {
    var p = object.package || {};
    var keywords = (p.keywords || []).map(function (k) {
      return String(k).toLowerCase();
    });
    var links = p.links || {};
    var description = String(p.description || "").trim();
    var name = String(p.name || "");
    return {
      name: name,
      description: description,
      version: String(p.version || ""),
      date: String(p.date || ""),
      author: String((p.publisher && p.publisher.username) || ""),
      monthly: Number((object.downloads && object.downloads.monthly) || 0),
      source: httpsLink(links.repository),
      kind: kindOf(name, keywords, description),
      forChatty: keywords.indexOf("chatty-plugin") !== -1 || keywords.indexOf("chatty-theme") !== -1
    };
  }

  function fetchKeyword(keyword, from, into) {
    return fetch(SEARCH + encodeURIComponent(keyword) + "&from=" + from, { headers: { Accept: "application/json" } })
      .then(function (res) {
        if (!res.ok) throw new Error("npm " + res.status);
        return res.json();
      })
      .then(function (json) {
        var objects = json.objects || [];
        objects.forEach(function (o) {
          into.push(o);
        });
        var next = from + objects.length;
        // A bound on the pages, so a surprising answer can never loop.
        return objects.length > 0 && next < Number(json.total || 0) && next < 2000
          ? fetchKeyword(keyword, next, into)
          : into;
      });
  }

  var loading = null;
  function load() {
    if (loading) return loading;
    try {
      var cached = JSON.parse(sessionStorage.getItem(CACHE_KEY) || "null");
      if (cached && Date.now() - cached.at < TTL && Array.isArray(cached.items) && cached.items.length > 0) {
        loading = Promise.resolve(cached.items);
        return loading;
      }
    } catch (e) {}
    var keywords = KEYWORDS.plugin.concat(KEYWORDS.theme);
    loading = Promise.all(
      keywords.map(function (keyword) {
        return fetchKeyword(keyword, 0, []);
      })
    )
      .then(function (lists) {
        var seen = {};
        var items = [];
        lists.forEach(function (list) {
          list.forEach(function (object) {
            var item = trim(object);
            if (!item.name || seen[item.name]) return;
            seen[item.name] = true;
            items.push(item);
          });
        });
        if (items.length === 0) return null;
        try {
          sessionStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), items: items }));
        } catch (e) {}
        return items;
      })
      .catch(function () {
        // Let a later visit to the page try again.
        loading = null;
        return null;
      });
    return loading;
  }

  var ORDERS = {
    downloads: function (a, b) {
      return b.monthly - a.monthly || a.name.localeCompare(b.name);
    },
    updated: function (a, b) {
      return b.date.localeCompare(a.date) || a.name.localeCompare(b.name);
    },
    name: function (a, b) {
      return a.name.localeCompare(b.name);
    }
  };

  // What the visitor chose, per list, so that it survives the page redrawing.
  var state = {
    plugin: { query: "", order: "downloads", shown: PAGE },
    theme: { query: "", order: "downloads", shown: PAGE }
  };

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function installCommand(name) {
    return "chatty i " + name;
  }

  function copy(text, button, words) {
    var done = function () {
      button.textContent = words.copied;
      setTimeout(function () {
        button.textContent = words.copy;
      }, 1600);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () {});
    }
  }

  function card(item, words) {
    var node = el("div", "cc-plugin");

    var head = el("div", "cc-plugin-head");
    var title = el("a", "cc-plugin-name", item.name);
    title.href = "https://www.npmjs.com/package/" + item.name;
    title.target = "_blank";
    title.rel = "noopener noreferrer";
    head.appendChild(title);
    if (item.name === BUILTIN) head.appendChild(el("span", "cc-plugin-badge", words.builtin));
    else if (item.forChatty) head.appendChild(el("span", "cc-plugin-badge", words.forChatty));
    node.appendChild(head);

    node.appendChild(el("p", "cc-plugin-desc", item.description));

    var meta = [];
    if (item.author) meta.push(fill(words.by, { who: item.author }));
    if (item.version) meta.push("v" + item.version);
    if (item.date) meta.push(item.date.slice(0, 4));
    // npm has no count yet for a package published in the last few days.
    if (item.monthly > 0) {
      meta.push(fill(words.monthly, { n: item.monthly.toLocaleString(lang() === "pt" ? "pt-BR" : "en-US") }));
    }
    node.appendChild(el("div", "cc-plugin-meta", meta.join(" · ")));

    var actions = el("div", "cc-plugin-actions");
    if (item.name !== BUILTIN) {
      var command = installCommand(item.name);
      actions.appendChild(el("code", "cc-plugin-cmd", command));
      var button = el("button", "cc-plugin-copy", words.copy);
      button.type = "button";
      button.addEventListener("click", function () {
        copy(command, button, words);
      });
      actions.appendChild(button);
    }
    if (item.source) {
      var source = el("a", "cc-plugin-source", words.source);
      source.href = item.source;
      source.target = "_blank";
      source.rel = "noopener noreferrer";
      actions.appendChild(source);
    }
    node.appendChild(actions);
    return node;
  }

  function matches(item, query) {
    if (!query) return true;
    var text = (item.name + " " + item.description + " " + item.author).toLowerCase();
    return query
      .toLowerCase()
      .split(/\s+/)
      .every(function (word) {
        return text.indexOf(word) !== -1;
      });
  }

  function draw(live, kind, items) {
    var words = TEXT[lang()];
    var mine = state[kind];
    var grid = live.querySelector(".cc-gallery-grid");
    var count = live.querySelector(".cc-gallery-count");
    var more = live.querySelector(".cc-gallery-more");
    var found = items
      .filter(function (item) {
        return matches(item, mine.query);
      })
      .sort(ORDERS[mine.order] || ORDERS.downloads);
    // What comes with Chatty leads the list it belongs to.
    found.sort(function (a, b) {
      return (b.name === BUILTIN) - (a.name === BUILTIN);
    });
    var visible = found.slice(0, mine.shown);

    while (grid.firstChild) grid.removeChild(grid.firstChild);
    if (found.length === 0) grid.appendChild(el("p", "cc-gallery-none", words.none));
    visible.forEach(function (item) {
      grid.appendChild(card(item, words));
    });
    count.textContent = fill(words.shown, { a: visible.length, b: found.length });
    more.hidden = visible.length >= found.length;
  }

  function mount(container, kind, all) {
    var words = TEXT[lang()];
    var items = all.filter(function (item) {
      return item.kind === kind;
    });
    if (items.length === 0) return;
    var mine = state[kind];

    var live = el("div", "cc-gallery-live");
    live.setAttribute("data-cc-lang", lang());

    var bar = el("div", "cc-gallery-bar");
    var input = el("input", "cc-gallery-search");
    input.type = "search";
    input.value = mine.query;
    input.placeholder = fill(words.search, { n: items.length, kind: words[kind] });
    input.setAttribute("aria-label", input.placeholder);
    bar.appendChild(input);

    var select = el("select", "cc-gallery-sort");
    select.setAttribute("aria-label", words.sort);
    ["downloads", "updated", "name"].forEach(function (order) {
      var option = el("option", "", words[order]);
      option.value = order;
      select.appendChild(option);
    });
    select.value = mine.order;
    bar.appendChild(select);
    bar.appendChild(el("span", "cc-gallery-count"));
    live.appendChild(bar);

    live.appendChild(el("div", "cc-gallery-grid"));
    var more = el("button", "cc-gallery-more", words.more);
    more.type = "button";
    live.appendChild(more);

    input.addEventListener("input", function () {
      mine.query = input.value.trim();
      mine.shown = PAGE;
      draw(live, kind, items);
    });
    select.addEventListener("change", function () {
      mine.order = select.value;
      mine.shown = PAGE;
      draw(live, kind, items);
    });
    more.addEventListener("click", function () {
      mine.shown += PAGE;
      draw(live, kind, items);
    });

    container.appendChild(live);
    container.setAttribute("data-cc-live", "");
    draw(live, kind, items);
  }

  function apply() {
    var containers = document.querySelectorAll("[data-cc-gallery]");
    if (containers.length === 0) return;
    load().then(function (items) {
      if (!items) return;
      Array.prototype.forEach.call(document.querySelectorAll("[data-cc-gallery]"), function (container) {
        var kind = container.getAttribute("data-cc-gallery");
        if (!state[kind]) return;
        var live = container.querySelector(".cc-gallery-live");
        if (live && live.getAttribute("data-cc-lang") === lang()) {
          // The page may have redrawn the container around the list.
          if (!container.hasAttribute("data-cc-live")) container.setAttribute("data-cc-live", "");
          return;
        }
        if (live) container.removeChild(live);
        mount(container, kind, items);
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
