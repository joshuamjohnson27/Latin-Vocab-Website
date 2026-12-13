(function () {
  "use strict";

  var CFG = Object.assign({
    siteTitle: "Dartmouth Latin Vocabulary Tool (DLVT)",
    sheetCsvUrl: "",
    fallbackCsvUrl: "vocab.csv",
    learnRoundSize: 7
  }, window.LATIN_CONFIG || {});

  var STORE = "latinvocab.v1.";
  var app = document.getElementById("app");

  // ---------------------------------------------------------------
  // Small helpers
  // ---------------------------------------------------------------
  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v === null || v === undefined || v === false) return;
        if (k === "class") node.className = v;
        else if (k === "text") node.textContent = v;
        else if (k.slice(0, 2) === "on") node.addEventListener(k.slice(2), v);
        else node.setAttribute(k, v === true ? "" : v);
      });
    }
    (children || []).forEach(function (c) {
      if (c === null || c === undefined || c === false) return;
      node.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
    });
    return node;
  }
  function load(key, dflt) {
    try { var v = localStorage.getItem(STORE + key); return v ? JSON.parse(v) : dflt; }
    catch (e) { return dflt; }
  }
  function save(key, val) {
    try { localStorage.setItem(STORE + key, JSON.stringify(val)); } catch (e) { /* private mode */ }
  }
  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }

  // ---------------------------------------------------------------
  // CSV parsing and vocabulary loading
  // ---------------------------------------------------------------
  function parseCsv(text) {
    var rows = [], row = [], field = "", i = 0, q = false;
    text = text.replace(/^﻿/, "");
    while (i < text.length) {
      var c = text[i];
      if (q) {
        if (c === '"') {
          if (text[i + 1] === '"') { field += '"'; i++; } else q = false;
        } else field += c;
      } else if (c === '"') q = true;
      else if (c === ",") { row.push(field); field = ""; }
      else if (c === "\n" || c === "\r") {
        if (c === "\r" && text[i + 1] === "\n") i++;
        row.push(field); rows.push(row); row = []; field = "";
      } else field += c;
      i++;
    }
    if (field !== "" || row.length) { row.push(field); rows.push(row); }
    return rows;
  }

  function normHeader(h) { return String(h || "").toLowerCase().replace(/[^a-z]/g, ""); }

  function rowsToWords(rows) {
    // Find the header row (the one whose cells include "Latin" and "English").
    var hi = -1;
    for (var r = 0; r < Math.min(rows.length, 10); r++) {
      var hs = rows[r].map(normHeader);
      if (hs.indexOf("latin") >= 0 && hs.indexOf("english") >= 0) { hi = r; break; }
    }
    if (hi < 0) throw new Error("Could not find a header row with Latin and English columns.");
    var hs2 = rows[hi].map(normHeader);
    function col(names) {
      for (var n = 0; n < names.length; n++) {
        var idx = hs2.indexOf(names[n]);
        if (idx >= 0) return idx;
      }
      return -1;
    }
    var C = {
      latin: col(["latin"]), english: col(["english"]), stage: col(["stage"]),
      list: col(["list"]), pos: col(["partofspeech", "pos"]),
      decl: col(["declensionconjugation", "declension", "conjugation"]),
      dict: col(["dictionaryentry", "dictionary"]), rank: col(["dickinsonrank", "rank"])
    };
    function get(row, k) { return C[k] >= 0 ? String(row[C[k]] || "").trim() : ""; }
    var words = [], seen = {};
    for (var i = hi + 1; i < rows.length; i++) {
      var row = rows[i];
      var latin = get(row, "latin"), english = get(row, "english");
      if (!latin || !english) continue; // skip incomplete rows quietly
      var stage = parseInt(get(row, "stage"), 10);
      var list = get(row, "list") || "main";
      var key = latin + "|" + english + "|" + (isNaN(stage) ? "" : stage);
      if (seen[key]) continue;
      seen[key] = true;
      words.push({
        key: key, latin: latin, english: english,
        stage: isNaN(stage) ? null : stage, list: list,
        pos: get(row, "pos"), decl: get(row, "decl"), dict: get(row, "dict"),
        rank: get(row, "rank")
      });
    }
    if (!words.length) throw new Error("The sheet has no complete rows.");
    return words;
  }

  function fetchText(url) {
    return fetch(url, { cache: "no-store" }).then(function (res) {
      if (!res.ok) throw new Error("HTTP " + res.status);
      return res.text();
    });
  }

  function loadVocab() {
    var sources = [];
    if (CFG.sheetCsvUrl) sources.push({ url: CFG.sheetCsvUrl, label: "live" });
    function fromFallback(why) {
      var cached = load("sheetCache", null);
      if (why && cached && cached.text) {
        return Promise.resolve({ words: rowsToWords(parseCsv(cached.text)), source: "cache", when: cached.when });
      }
      return fetchText(CFG.fallbackCsvUrl).then(function (t) {
        return { words: rowsToWords(parseCsv(t)), source: why ? "fallback-after-error" : "bundled" };
      });
    }
    if (!sources.length) return fromFallback(null);
    return fetchText(CFG.sheetCsvUrl).then(function (t) {
      var words = rowsToWords(parseCsv(t));
      save("sheetCache", { text: t, when: Date.now() });
      return { words: words, source: "live" };
    }).catch(function (err) {
      console.warn("Live sheet failed, using saved copy:", err);
      return fromFallback(err);
    });
  }

  // ---------------------------------------------------------------
  // Answer checking
  // ---------------------------------------------------------------
  function stripMacrons(s) {
    return s.normalize("NFD").replace(/[̀-ͯ]/g, "").normalize("NFC");
  }
  function basicNorm(s, ignoreMacrons) {
    s = String(s || "").toLowerCase().normalize("NFC");
    if (ignoreMacrons) s = stripMacrons(s);
    return s.replace(/[’']/g, "").replace(/[^\p{L}\p{N} ]+/gu, " ").replace(/\s+/g, " ").trim();
  }
  function stripEnglishFiller(s) {
    return s.replace(/^(to|the|a|an|i|he|she|it|they|we|you) /, "").trim();
  }

  // All the forms an English meaning can be typed in.
  function englishVariants(english) {
    var out = {};
    function add(v) { v = stripEnglishFiller(basicNorm(v, true)); if (v) out[v] = true; }
    add(english);
    add(english.replace(/\([^)]*\)/g, " "));
    english.split(/[,;/]| or /).forEach(function (part) {
      add(part);
      add(part.replace(/\([^)]*\)/g, " "));        // "lady (of the house)" -> "lady"
      add(part.replace(/[()]/g, " "));              // -> "lady of the house"
    });
    return Object.keys(out);
  }

  // All the forms a Latin entry can be typed in.
  function latinVariants(latin, ignoreMacrons) {
    var out = {};
    function add(v) { v = basicNorm(v, ignoreMacrons); if (v) out[v] = true; }
    var noParen = latin.replace(/\([^)]*\)/g, " ");
    add(latin);
    add(noParen);
    var head = noParen.split(/[,:;]/)[0];
    add(head);
    // "rēx: rēgem, m." -> also "rēx"; "lītus, n." -> "lītus"
    add(head.replace(/\b(m|f|n)\b\.?/g, " "));
    latin.split(/\s+or\s+|\//).forEach(function (p) { add(p.split(/[,:;(]/)[0]); });
    return Object.keys(out);
  }

  function levenshtein(a, b) {
    if (a === b) return 0;
    var m = a.length, n = b.length, prev = [], cur = [], i, j;
    for (j = 0; j <= n; j++) prev[j] = j;
    for (i = 1; i <= m; i++) {
      cur = [i];
      for (j = 1; j <= n; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
      prev = cur;
    }
    return prev[n];
  }

  // Returns { ok: bool, note: string|null }
  function checkTyped(word, answerSide, typed, ignoreMacrons) {
    if (!basicNorm(typed, true)) return { ok: false, note: null };
    if (answerSide === "english") {
      var t = stripEnglishFiller(basicNorm(typed, true));
      var vs = englishVariants(word.english);
      if (vs.indexOf(t) >= 0) return { ok: true, note: null };
      for (var i = 0; i < vs.length; i++) {
        var allowed = vs[i].length >= 10 ? 2 : vs[i].length >= 5 ? 1 : 0;
        if (allowed && levenshtein(t, vs[i]) <= allowed) {
          return { ok: true, note: "Close enough. Watch the spelling: " + word.english };
        }
      }
      return { ok: false, note: null };
    }
    // Latin answer: no spelling slack, because one letter changes the word.
    var tl = basicNorm(typed, ignoreMacrons);
    if (latinVariants(word.latin, ignoreMacrons).indexOf(tl) >= 0) {
      var exact = latinVariants(word.latin, false).indexOf(basicNorm(typed, false)) >= 0;
      var hasMacrons = stripMacrons(word.latin) !== word.latin;
      return { ok: true, note: !exact && hasMacrons ? "Correct. Remember the macrons: " + word.latin : null };
    }
    if (!ignoreMacrons && latinVariants(word.latin, true).indexOf(basicNorm(typed, true)) >= 0) {
      return { ok: false, note: "Right word, but the macrons are missing or misplaced." };
    }
    return { ok: false, note: null };
  }

  // ---------------------------------------------------------------
  // State: vocabulary, selection, settings
  // ---------------------------------------------------------------
  var VOCAB = [];
  var STAGES = [];
  var LISTS = [];
  var sourceInfo = null;

  var settings = Object.assign({
    direction: "la-en",        // la-en | en-la | both
    ignoreMacrons: true,
    learnTypes: "mc-typed",    // mc-typed | mc | typed
    cardsShuffle: false,
    cardsFront: "latin"        // latin | english
  }, load("settings", {}));

  var selection = load("selection", null);

  function saveSettings() { save("settings", settings); }
  function saveSelection() { save("selection", selection); }

  function listLabel(l) {
    if (l === "main") return "Main vocabulary";
    if (l === "x") return "Extra words";
    return l.charAt(0).toUpperCase() + l.slice(1);
  }

  function parseRangeList(s) {
    var out = [];
    String(s || "").split(",").forEach(function (part) {
      var m = part.trim().match(/^(\d+)(?:-(\d+))?$/);
      if (!m) return;
      var a = +m[1], b = m[2] ? +m[2] : a;
      for (var i = Math.min(a, b); i <= Math.max(a, b); i++) out.push(i);
    });
    return out;
  }
  function formatRangeList(nums) {
    nums = nums.slice().sort(function (a, b) { return a - b; });
    var parts = [], i = 0;
    while (i < nums.length) {
      var j = i;
      while (j + 1 < nums.length && nums[j + 1] === nums[j] + 1) j++;
      parts.push(i === j ? String(nums[i]) : nums[i] + "-" + nums[j]);
      i = j + 1;
    }
    return parts.join(",");
  }

  function initSelection() {
    // A link like ?stages=1-5&lists=main (for example from Canvas) sets the words.
    var params = new URLSearchParams(location.search);
    var fromUrl = params.has("stages") || params.has("lists");
    if (fromUrl) {
      var st = params.has("stages") ? parseRangeList(params.get("stages")) : STAGES.slice();
      var ls = params.has("lists") ? params.get("lists").split(",").map(function (s) { return s.trim(); }) : LISTS.slice();
      selection = {
        stages: st.filter(function (s) { return STAGES.indexOf(s) >= 0; }),
        lists: ls.filter(function (l) { return LISTS.indexOf(l) >= 0; })
      };
      if (!selection.lists.length) selection.lists = LISTS.slice();
      saveSelection();
      return;
    }
    if (!selection || !selection.stages || !selection.lists) {
      selection = { stages: STAGES.length ? [STAGES[0]] : [], lists: LISTS.slice() };
    }
    selection.stages = selection.stages.filter(function (s) { return STAGES.indexOf(s) >= 0; });
    selection.lists = selection.lists.filter(function (l) { return LISTS.indexOf(l) >= 0; });
    if (!selection.lists.length) selection.lists = LISTS.slice();
    saveSelection();
  }

  function selectedWords() {
    return VOCAB.filter(function (w) {
      return selection.stages.indexOf(w.stage) >= 0 && selection.lists.indexOf(w.list) >= 0;
    });
  }
  function selectionKey() {
    return formatRangeList(selection.stages) + "|" + selection.lists.slice().sort().join(",");
  }
  function selectionLabel() {
    var s = selection.stages;
    if (!s.length) return "No stages chosen";
    var label = (s.length === 1 ? "Stage " : "Stages ") + formatRangeList(s).replace(/,/g, ", ").replace(/-/g, "–");
    if (selection.lists.length < LISTS.length) label += " · " + selection.lists.map(listLabel).join(", ");
    return label;
  }

  // ---------------------------------------------------------------
  // Routing
  // ---------------------------------------------------------------
  var cleanup = null; // called when leaving a view (removes key handlers)
  function route() {
    if (cleanup) { cleanup(); cleanup = null; }
    var h = location.hash.replace(/^#/, "");
    document.querySelectorAll("[data-nav]").forEach(function (a) {
      var on = (a.getAttribute("data-nav") === (h || "home"));
      a.classList.toggle("active", on);
      if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
    clear(app);
    if (h === "cards") renderCards();
    else if (h === "learn") renderLearn();
    else if (h === "list") renderWordList();
    else renderHome();
    window.scrollTo(0, 0);
  }
  function go(h) {
    if (location.hash.replace(/^#/, "") === h) route(); else location.hash = h;
  }
  function onKey(fn) {
    document.addEventListener("keydown", fn);
    var prev = cleanup;
    cleanup = function () { document.removeEventListener("keydown", fn); if (prev) prev(); };
  }
  function typingInField(e) {
    var t = e.target;
    return t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT");
  }

  // ---------------------------------------------------------------
  // Home: choose stages and lists
  // ---------------------------------------------------------------
  function renderHome() {
    var counts = {};
    VOCAB.forEach(function (w) {
      if (selection.lists.indexOf(w.list) >= 0) counts[w.stage] = (counts[w.stage] || 0) + 1;
    });
    var anchor = null;

    var summary = el("p", { class: "sel-summary", "aria-live": "polite" });
    var startBtns = [];
    function refresh() {
      var n = selectedWords().length;
      summary.textContent = n ? n + " words selected · " + selectionLabel() : "Pick at least one stage to start.";
      startBtns.forEach(function (b) { b.disabled = !n; });
      saveSelection();
    }

    var grid = el("div", { class: "stage-grid", role: "group", "aria-label": "Stages" });
    function drawGrid() {
      clear(grid);
      STAGES.forEach(function (s) {
        var on = selection.stages.indexOf(s) >= 0;
        grid.appendChild(el("button", {
          type: "button", class: "stage" + (on ? " on" : ""), "aria-pressed": on ? "true" : "false",
          title: (counts[s] || 0) + " words",
          onclick: function (e) {
            if (e.shiftKey && anchor !== null) {
              var a = Math.min(anchor, s), b = Math.max(anchor, s);
              STAGES.forEach(function (x) {
                if (x >= a && x <= b && selection.stages.indexOf(x) < 0) selection.stages.push(x);
              });
            } else if (selection.stages.indexOf(s) >= 0) {
              selection.stages = selection.stages.filter(function (x) { return x !== s; });
            } else selection.stages.push(s);
            anchor = s;
            drawGrid(); refresh();
          }
        }, [el("span", { class: "stage-num", text: String(s) }), el("span", { class: "stage-count", text: (counts[s] || 0) + "" })]));
      });
    }

    var rangeFrom = el("input", { type: "number", min: STAGES[0], max: STAGES[STAGES.length - 1], value: STAGES[0], "aria-label": "From stage", class: "num" });
    var rangeTo = el("input", { type: "number", min: STAGES[0], max: STAGES[STAGES.length - 1], value: STAGES[Math.min(4, STAGES.length - 1)], "aria-label": "To stage", class: "num" });

    var listBoxes = el("div", { class: "checks" }, LISTS.map(function (l) {
      var n = VOCAB.filter(function (w) { return w.list === l; }).length;
      var cb = el("input", {
        type: "checkbox", checked: selection.lists.indexOf(l) >= 0,
        onchange: function () {
          if (cb.checked) selection.lists.push(l);
          else selection.lists = selection.lists.filter(function (x) { return x !== l; });
          if (!selection.lists.length) { selection.lists = [l]; cb.checked = true; }
          // recount stage badges
          counts = {};
          VOCAB.forEach(function (w) { if (selection.lists.indexOf(w.list) >= 0) counts[w.stage] = (counts[w.stage] || 0) + 1; });
          drawGrid(); refresh();
        }
      });
      return el("label", { class: "check" }, [cb, " " + listLabel(l) + " ", el("span", { class: "muted", text: "(" + n + ")" })]);
    }));

    function radioGroup(name, current, options, onchange) {
      return el("div", { class: "seg", role: "radiogroup" }, options.map(function (o) {
        var id = name + "-" + o[0];
        return el("span", {}, [
          el("input", { type: "radio", name: name, id: id, value: o[0], checked: current === o[0], onchange: function () { onchange(o[0]); } }),
          el("label", { for: id, text: o[1] })
        ]);
      }));
    }

    var cardsBtn = el("button", { type: "button", class: "btn primary big", onclick: function () { go("cards"); } }, ["Flashcards"]);
    var learnBtn = el("button", { type: "button", class: "btn primary big", onclick: function () { go("learn"); } }, ["Learn"]);
    var listBtn = el("button", { type: "button", class: "btn ghost", onclick: function () { go("list"); } }, ["See the word list"]);
    startBtns = [cardsBtn, learnBtn, listBtn];

    app.appendChild(el("section", { class: "panel" }, [
      el("h1", { text: "Choose your words" }),
      el("p", { class: "muted", text: "Tap stages to add or remove them. Hold Shift and tap to select a run of stages. The small number on each stage is how many words it has." }),
      grid,
      el("div", { class: "row wrap gap" }, [
        el("span", { class: "muted", text: "Quick pick: stages" }), rangeFrom, el("span", { text: "to" }), rangeTo,
        el("button", { type: "button", class: "btn", onclick: function () {
          var a = +rangeFrom.value, b = +rangeTo.value, lo = Math.min(a, b), hi = Math.max(a, b);
          selection.stages = STAGES.filter(function (s) { return s >= lo && s <= hi; });
          drawGrid(); refresh();
        } }, ["Select"]),
        el("button", { type: "button", class: "btn ghost", onclick: function () { selection.stages = []; drawGrid(); refresh(); } }, ["Clear"])
      ]),
      el("h2", { text: "Lists" }),
      listBoxes,
      el("h2", { text: "Study direction" }),
      radioGroup("dir", settings.direction, [["la-en", "Latin → English"], ["en-la", "English → Latin"], ["both", "Both"]], function (v) { settings.direction = v; saveSettings(); }),
      el("label", { class: "check top-gap" }, [
        el("input", { type: "checkbox", checked: settings.ignoreMacrons, onchange: function (e) { settings.ignoreMacrons = e.target.checked; saveSettings(); } }),
        " Ignore macrons when I type Latin answers (ā and a count the same)"
      ]),
      summary,
      el("div", { class: "row wrap gap" }, [cardsBtn, learnBtn, listBtn])
    ]));
    drawGrid(); refresh();
  }

  // ---------------------------------------------------------------
  // Word list
  // ---------------------------------------------------------------
  function renderWordList() {
    var words = selectedWords().slice().sort(function (a, b) { return (a.stage - b.stage); });
    var filter = el("input", { type: "search", placeholder: "Search Latin or English", class: "search", "aria-label": "Search the word list" });
    var tbody = el("tbody");
    function draw() {
      clear(tbody);
      var q = basicNorm(filter.value, true);
      words.forEach(function (w) {
        if (q && basicNorm(w.latin + " " + w.english + " " + w.dict, true).indexOf(q) < 0) return;
        tbody.appendChild(el("tr", {}, [
          el("td", { class: "la", text: w.latin }),
          el("td", { text: w.english }),
          el("td", { class: "muted", text: [w.pos, w.decl ? "(" + w.decl + ")" : ""].join(" ").trim() }),
          el("td", { class: "muted num-col", text: w.stage === null ? "" : String(w.stage) })
        ]));
      });
    }
    filter.addEventListener("input", draw);
    app.appendChild(el("section", { class: "panel" }, [
      el("div", { class: "row between wrap" }, [
        el("h1", { text: "Word list" }),
        el("a", { href: "#", class: "btn ghost" }, ["Change words"])
      ]),
      el("p", { class: "muted", text: words.length + " words · " + selectionLabel() }),
      filter,
      el("div", { class: "table-wrap" }, [el("table", { class: "words" }, [
        el("thead", {}, [el("tr", {}, [el("th", { text: "Latin" }), el("th", { text: "English" }), el("th", { text: "Type" }), el("th", { text: "Stage" })])]),
        tbody
      ])])
    ]));
    draw();
  }

  function emptyNotice() {
    app.appendChild(el("section", { class: "panel center" }, [
      el("h1", { text: "No words chosen yet" }),
      el("p", { text: "Pick one or more stages first." }),
      el("a", { href: "#", class: "btn primary" }, ["Choose words"])
    ]));
  }

  function detailLine(w) {
    var bits = [];
    if (w.pos) bits.push(w.pos);
    if (w.decl) bits.push(/^\d/.test(w.decl) && w.pos.indexOf("verb") >= 0 ? "conj. " + w.decl : /^\d/.test(w.decl) && w.pos === "noun" ? "decl. " + w.decl : w.decl);
    if (w.stage !== null) bits.push("stage " + w.stage);
    return bits.join(" · ");
  }

  // ---------------------------------------------------------------
  // Flashcards
  // ---------------------------------------------------------------
  function renderCards() {
    var base = selectedWords();
    if (!base.length) return emptyNotice();
    var deck = settings.cardsShuffle ? shuffle(base) : base.slice();
    var idx = 0, flipped = false;

    var counter = el("span", { class: "counter" });
    var bar = el("div", { class: "bar" }, [el("div", { class: "bar-fill" })]);
    var faceFront = el("div", { class: "face front" });
    var faceBack = el("div", { class: "face back" });
    var card = el("button", { type: "button", class: "card", "aria-live": "polite", onclick: flip }, [faceFront, faceBack]);

    function sideContent(w, side) {
      if (side === "latin") {
        return [el("div", { class: "la big-word", text: w.latin }),
                w.dict && w.dict !== w.latin ? el("div", { class: "dict", text: w.dict }) : null];
      }
      return [el("div", { class: "en big-word", text: w.english })];
    }
    function draw() {
      var w = deck[idx];
      var front = settings.cardsFront, back = front === "latin" ? "english" : "latin";
      clear(faceFront); clear(faceBack);
      sideContent(w, front).forEach(function (n) { if (n) faceFront.appendChild(n); });
      sideContent(w, back).forEach(function (n) { if (n) faceBack.appendChild(n); });
      faceBack.appendChild(el("div", { class: "meta", text: detailLine(w) }));
      faceFront.appendChild(el("div", { class: "hint", text: "Tap or press Space to flip" }));
      card.classList.toggle("flipped", flipped);
      card.setAttribute("aria-label", flipped ? "Back of card" : "Front of card");
      counter.textContent = (idx + 1) + " / " + deck.length;
      bar.firstChild.style.width = ((idx + 1) / deck.length * 100) + "%";
    }
    function flip() { flipped = !flipped; draw(); }
    function move(d) {
      var n = idx + d;
      if (n < 0 || n >= deck.length) return;
      idx = n; flipped = false; draw();
    }

    var shuffleCb = el("input", { type: "checkbox", checked: settings.cardsShuffle, onchange: function (e) {
      settings.cardsShuffle = e.target.checked; saveSettings();
      deck = settings.cardsShuffle ? shuffle(base) : base.slice(); idx = 0; flipped = false; draw();
    } });
    var frontSel = el("select", { "aria-label": "Show first", onchange: function (e) {
      settings.cardsFront = e.target.value; saveSettings(); flipped = false; draw();
    } }, [
      el("option", { value: "latin", selected: settings.cardsFront === "latin", text: "Latin first" }),
      el("option", { value: "english", selected: settings.cardsFront === "english", text: "English first" })
    ]);

    app.appendChild(el("section", { class: "panel" }, [
      el("div", { class: "row between wrap" }, [
        el("div", {}, [el("h1", { text: "Flashcards" }), el("p", { class: "muted tight", text: selectionLabel() })]),
        el("div", { class: "row gap wrap" }, [frontSel, el("label", { class: "check" }, [shuffleCb, " Shuffle"])])
      ]),
      bar,
      el("div", { class: "card-wrap" }, [card]),
      el("div", { class: "row between center-v" }, [
        el("button", { type: "button", class: "btn", onclick: function () { move(-1); }, "aria-label": "Previous card" }, ["← Back"]),
        counter,
        el("button", { type: "button", class: "btn", onclick: function () { move(1); }, "aria-label": "Next card" }, ["Next →"])
      ]),
      el("p", { class: "muted small center", text: "Keyboard: Space flips, ← and → move between cards." }),
      el("div", { class: "row center gap top-gap" }, [
        el("button", { type: "button", class: "btn primary", onclick: function () { go("learn"); } }, ["Learn these words"])
      ])
    ]));
    onKey(function (e) {
      if (typingInField(e)) return;
      if (e.key === " " || e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); flip(); }
      else if (e.key === "ArrowRight") move(1);
      else if (e.key === "ArrowLeft") move(-1);
    });
    draw();
  }

  // ---------------------------------------------------------------
  // Learn
  //   Each word must be answered correctly twice in a row to be mastered:
  //   first as multiple choice, then typed (or as chosen in settings).
  //   Words are studied in small rounds. A missed word drops back a step and
  //   comes back again later in the same round.
  // ---------------------------------------------------------------
  function stepsFor(types) {
    if (types === "mc") return ["mc", "mc"];
    if (types === "typed") return ["typed", "typed"];
    return ["mc", "typed"];
  }

  function newLearnState(words) {
    return {
      created: Date.now(),
      types: settings.learnTypes,
      items: words.map(function (w) { return { key: w.key, level: 0, seen: 0, misses: 0 }; }),
      round: null,
      roundNo: 0
    };
  }

  function renderLearn() {
    var words = selectedWords();
    if (!words.length) return emptyNotice();
    var byKey = {};
    words.forEach(function (w) { byKey[w.key] = w; });
    var skey = "learn:" + selectionKey();
    var st = load(skey, null);

    // Re-sync a saved session with the current sheet (words added or removed).
    if (st && st.items) {
      st.items = st.items.filter(function (it) { return byKey[it.key]; });
      var have = {};
      st.items.forEach(function (it) { have[it.key] = true; });
      words.forEach(function (w) { if (!have[w.key]) st.items.push({ key: w.key, level: 0, seen: 0, misses: 0 }); });
      if (st.round) st.round.queue = st.round.queue.filter(function (k) { return byKey[k]; });
    } else {
      st = null;
    }
    if (!st || !st.items.length) st = newLearnState(words);
    var steps = stepsFor(st.types);

    function persist() { save(skey, st); }
    function item(k) { for (var i = 0; i < st.items.length; i++) if (st.items[i].key === k) return st.items[i]; return null; }
    function mastered(it) { return it.level >= steps.length; }
    function counts() {
      var c = { done: 0, learning: 0, fresh: 0 };
      st.items.forEach(function (it) {
        if (mastered(it)) c.done++; else if (it.seen) c.learning++; else c.fresh++;
      });
      return c;
    }

    function startRound() {
      var pending = st.items.filter(function (it) { return !mastered(it); });
      if (!pending.length) { st.round = null; persist(); return showFinished(); }
      // Words already started come first, then new words in a random order.
      var started = shuffle(pending.filter(function (it) { return it.seen; }));
      var fresh = shuffle(pending.filter(function (it) { return !it.seen; }));
      var pick = started.concat(fresh).slice(0, Math.max(1, CFG.learnRoundSize | 0));
      st.roundNo++;
      st.round = { queue: shuffle(pick.map(function (it) { return it.key; })), results: {}, requeued: {} };
      persist();
      nextQuestion();
    }

    function nextQuestion() {
      if (!st.round || !st.round.queue.length) return showRoundSummary();
      var k = st.round.queue[0];
      var it = item(k);
      if (!it || mastered(it)) { st.round.queue.shift(); persist(); return nextQuestion(); }
      askQuestion(byKey[k], it);
    }

    function directionFor() {
      if (settings.direction === "both") return Math.random() < 0.5 ? "la-en" : "en-la";
      return settings.direction;
    }

    function header() {
      var c = counts(), total = st.items.length;
      function seg(cls, n) { return el("div", { class: "seg-fill " + cls, style: "width:" + (n / total * 100) + "%" }); }
      return el("div", { class: "learn-head" }, [
        el("div", { class: "row between wrap" }, [
          el("div", {}, [el("h1", { text: "Learn" }), el("p", { class: "muted tight", text: selectionLabel() })]),
          learnOptions()
        ]),
        el("div", { class: "progress3", role: "img", "aria-label": c.done + " mastered, " + c.learning + " still learning, " + c.fresh + " not started" }, [
          seg("done", c.done), seg("learning", c.learning)
        ]),
        el("div", { class: "legend" }, [
          el("span", {}, [el("i", { class: "dot done" }), " Mastered " + c.done]),
          el("span", {}, [el("i", { class: "dot learning" }), " Learning " + c.learning]),
          el("span", {}, [el("i", { class: "dot fresh" }), " Not started " + c.fresh])
        ])
      ]);
    }

    function learnOptions() {
      var sel = el("select", { "aria-label": "Question types", onchange: function (e) {
        settings.learnTypes = e.target.value; saveSettings();
        // Changing question types restarts progress for this set of words.
        st = newLearnState(words); steps = stepsFor(st.types); persist(); startRound();
      } }, [
        el("option", { value: "mc-typed", selected: st.types === "mc-typed", text: "Multiple choice, then typed" }),
        el("option", { value: "mc", selected: st.types === "mc", text: "Multiple choice only" }),
        el("option", { value: "typed", selected: st.types === "typed", text: "Typed only" })
      ]);
      return el("div", { class: "row gap wrap" }, [
        sel,
        el("button", { type: "button", class: "btn ghost", onclick: function () {
          st = newLearnState(words); steps = stepsFor(st.types); persist(); startRound();
        } }, ["Start over"])
      ]);
    }

    function screen(children) {
      if (cleanup) { cleanup(); cleanup = null; }
      clear(app);
      app.appendChild(el("section", { class: "panel" }, [header()].concat(children)));
    }

    function distractors(w, answerSide) {
      var correct = answerSide === "english" ? w.english : w.latin;
      var norm = function (s) { return basicNorm(s, true); };
      var pool = words.length >= 8 ? words : VOCAB;
      var same = shuffle(pool.filter(function (x) { return x.pos && x.pos === w.pos && x.key !== w.key; }));
      var other = shuffle(pool.filter(function (x) { return x.key !== w.key; }));
      var out = [], used = {};
      used[norm(correct)] = true;
      same.concat(other).forEach(function (x) {
        if (out.length >= 3) return;
        var t = answerSide === "english" ? x.english : x.latin;
        if (used[norm(t)]) return;
        used[norm(t)] = true; out.push(t);
      });
      return out;
    }

    function askQuestion(w, it) {
      var dir = directionFor();
      var promptSide = dir === "la-en" ? "latin" : "english";
      var answerSide = dir === "la-en" ? "english" : "latin";
      var kind = steps[Math.min(it.level, steps.length - 1)];
      var levelBefore = it.level;
      var answered = false;

      var promptBox = el("div", { class: "prompt" }, [
        el("div", { class: "prompt-label", text: promptSide === "latin" ? "Latin" : "English" }),
        el("div", { class: (promptSide === "latin" ? "la" : "en") + " big-word", text: promptSide === "latin" ? w.latin : w.english }),
        promptSide === "english" && w.pos ? el("div", { class: "meta", text: w.pos }) : null
      ]);
      var feedback = el("div", { class: "feedback", "aria-live": "assertive" });
      var body = el("div", { class: "answer-area" });

      function finish(ok, givenText, note) {
        if (answered) return;
        answered = true;
        it.seen++;
        if (ok) {
          it.level++;
        } else {
          it.misses++;
          it.level = Math.max(0, it.level - 1);
        }
        st.round.results[w.key] = st.round.results[w.key] === false ? false : ok;
        st.round.queue.shift();
        if (!ok && !st.round.requeued[w.key]) {
          // Ask a missed word again before the round ends.
          st.round.requeued[w.key] = true;
          var pos = Math.min(st.round.queue.length, 2 + Math.floor(Math.random() * 2));
          st.round.queue.splice(pos, 0, w.key);
        } else if (ok && !mastered(it) && st.round.queue.indexOf(w.key) < 0) {
          // Correct but not yet mastered: next step comes later this round.
          st.round.queue.push(w.key);
        }
        persist();
        showFeedback(ok, givenText, note);
      }

      function showFeedback(ok, givenText, note) {
        var correctText = answerSide === "english" ? w.english : w.latin;
        clear(feedback);
        feedback.className = "feedback " + (ok ? "good" : "bad");
        feedback.appendChild(el("div", { class: "fb-title", text: ok ? pickPraise() : "Not quite. Study this one:" }));
        if (!ok) {
          if (givenText) feedback.appendChild(el("div", { class: "fb-line" }, [el("span", { class: "muted", text: "You said: " }), el("span", { class: "strike", text: givenText })]));
          feedback.appendChild(el("div", { class: "fb-line" }, [el("span", { class: "muted", text: "Answer: " }), el("strong", { class: answerSide === "latin" ? "la" : "", text: correctText })]));
        }
        if (note) feedback.appendChild(el("div", { class: "fb-note", text: note }));
        var dictBits = [w.dict && w.dict !== w.latin ? w.dict : "", detailLine(w)].filter(Boolean).join(" · ");
        if (!ok && dictBits) feedback.appendChild(el("div", { class: "fb-note muted", text: dictBits }));

        var btns = el("div", { class: "row gap wrap top-gap" });
        var cont = el("button", { type: "button", class: "btn primary", onclick: nextQuestion }, ["Continue"]);
        btns.appendChild(cont);
        if (!ok && kind === "typed" && givenText) {
          btns.appendChild(el("button", { type: "button", class: "btn ghost", onclick: function () {
            // "I was right": undo the miss and count it as correct.
            it.misses = Math.max(0, it.misses - 1);
            it.level = Math.min(steps.length, levelBefore + 1);
            st.round.results[w.key] = true;
            st.round.queue = st.round.queue.filter(function (k) { return k !== w.key; });
            if (!mastered(it)) st.round.queue.push(w.key);
            persist();
            nextQuestion();
          } }, ["I was right, count it"]));
        }
        feedback.appendChild(btns);
        cont.focus();
        if (ok && !note) {
          var t = setTimeout(nextQuestion, 900);
          var prev = cleanup;
          cleanup = function () { clearTimeout(t); if (prev) prev(); };
        }
      }

      if (kind === "mc") {
        var correctText = answerSide === "english" ? w.english : w.latin;
        var options = shuffle([correctText].concat(distractors(w, answerSide)));
        var btnEls = options.map(function (opt, i) {
          var b = el("button", { type: "button", class: "choice " + (answerSide === "latin" ? "la" : ""), onclick: function () { choose(i); } }, [
            el("span", { class: "choice-key", text: String(i + 1) }), el("span", { text: opt })
          ]);
          return b;
        });
        function choose(i) {
          if (answered) return;
          var ok = options[i] === correctText;
          btnEls.forEach(function (b, j) {
            b.disabled = true;
            if (options[j] === correctText) b.classList.add("right");
            else if (j === i) b.classList.add("wrong");
          });
          finish(ok, ok ? null : options[i], null);
        }
        body.appendChild(el("p", { class: "ask", text: "Choose the " + (answerSide === "english" ? "English meaning" : "Latin word") }));
        body.appendChild(el("div", { class: "choices" }, btnEls));
        body.appendChild(el("button", { type: "button", class: "link-btn", onclick: function () { if (!answered) { btnEls.forEach(function (b, j) { b.disabled = true; if (options[j] === correctText) b.classList.add("right"); }); finish(false, null, null); } } }, ["I don't know"]));
        screen([promptBox, body, feedback]);
        onKey(function (e) {
          if (typingInField(e)) return;
          if (!answered && /^[1-4]$/.test(e.key) && +e.key <= options.length) { e.preventDefault(); choose(+e.key - 1); }
          else if (answered && e.key === "Enter") { e.preventDefault(); nextQuestion(); }
        });
      } else {
        var input = el("input", {
          type: "text", class: "answer-input" + (answerSide === "latin" ? " la" : ""), autocomplete: "off",
          autocapitalize: "off", spellcheck: "false", lang: answerSide === "latin" ? "la" : "en",
          "aria-label": "Type the " + (answerSide === "english" ? "English meaning" : "Latin word"),
          placeholder: answerSide === "english" ? "Type the English" : "Type the Latin"
        });
        var form = el("form", { class: "typed", onsubmit: function (e) {
          e.preventDefault();
          if (answered) return nextQuestion();
          var val = input.value;
          if (!val.trim()) { input.focus(); return; }
          input.readOnly = true;
          var r = checkTyped(w, answerSide, val, settings.ignoreMacrons);
          finish(r.ok, val, r.note);
        } }, [input, el("button", { type: "submit", class: "btn primary" }, ["Check"])]);
        body.appendChild(el("p", { class: "ask", text: answerSide === "english"
          ? "Type the English meaning (any one meaning is fine)"
          : "Type the Latin word" + (settings.ignoreMacrons ? " (macrons optional)" : " (with macrons)") }));
        body.appendChild(form);
        if (answerSide === "latin") {
          body.appendChild(el("div", { class: "macron-keys", "aria-label": "Insert a letter with a macron" }, ["ā", "ē", "ī", "ō", "ū"].map(function (ch) {
            return el("button", { type: "button", class: "key", onclick: function () {
              if (answered) return;
              var s = input.selectionStart || input.value.length, e2 = input.selectionEnd || s;
              input.value = input.value.slice(0, s) + ch + input.value.slice(e2);
              input.focus(); input.setSelectionRange(s + 1, s + 1);
            } }, [ch]);
          })));
        }
        body.appendChild(el("button", { type: "button", class: "link-btn", onclick: function () { if (!answered) { input.readOnly = true; finish(false, null, null); } } }, ["I don't know"]));
        screen([promptBox, body, feedback]);
        onKey(function (e) {
          if (answered && e.key === "Enter" && !typingInField(e)) { e.preventDefault(); nextQuestion(); }
        });
        input.focus();
      }
    }

    var PRAISE = ["Correct!", "Nice work!", "Yes!", "Optime!", "Bene!", "Exactly!"];
    function pickPraise() { return PRAISE[Math.floor(Math.random() * PRAISE.length)]; }

    function showRoundSummary() {
      var res = st.round ? st.round.results : {};
      var keys = Object.keys(res);
      st.round = null; persist();
      var c = counts();
      if (c.done === st.items.length) return showFinished();
      var list = el("ul", { class: "round-list" }, keys.map(function (k) {
        var w = byKey[k]; if (!w) return null;
        var it = item(k);
        return el("li", { class: res[k] ? "ok" : "miss" }, [
          el("span", { class: "mark", "aria-hidden": "true", text: res[k] ? "✓" : "✗" }),
          el("span", { class: "la", text: w.latin }), el("span", { class: "muted", text: " · " + w.english }),
          el("span", { class: "tag", text: it && mastered(it) ? "mastered" : "learning" })
        ]);
      }));
      var cont = el("button", { type: "button", class: "btn primary big", onclick: startRound }, ["Continue to round " + (st.roundNo + 1)]);
      screen([
        el("div", { class: "summary" }, [
          el("h2", { text: "Round " + st.roundNo + " done" }),
          el("p", { text: c.done + " of " + st.items.length + " words mastered. Keep going!" }),
          list, cont
        ])
      ]);
      onKey(function (e) { if (e.key === "Enter" && !typingInField(e)) { e.preventDefault(); startRound(); } });
      cont.focus();
    }

    function showFinished() {
      var hardest = st.items.filter(function (it) { return it.misses > 0; })
        .sort(function (a, b) { return b.misses - a.misses; }).slice(0, 10);
      screen([
        el("div", { class: "summary center" }, [
          el("div", { class: "laurel", "aria-hidden": "true", text: "🏛️" }),
          el("h2", { text: "Euge! You mastered all " + st.items.length + " words." }),
          hardest.length ? el("p", { class: "muted", text: "Words you missed most:" }) : null,
          hardest.length ? el("ul", { class: "round-list" }, hardest.map(function (it) {
            var w = byKey[it.key];
            return el("li", {}, [el("span", { class: "la", text: w.latin }), el("span", { class: "muted", text: " · " + w.english }), el("span", { class: "tag", text: "missed " + it.misses + "×" })]);
          })) : null,
          el("div", { class: "row center gap wrap top-gap" }, [
            el("button", { type: "button", class: "btn primary", onclick: function () { st = newLearnState(words); persist(); startRound(); } }, ["Learn again"]),
            el("a", { href: "#cards", class: "btn" }, ["Flashcards"]),
            el("a", { href: "#", class: "btn ghost" }, ["Choose other words"])
          ])
        ])
      ]);
    }

    if (st.round && st.round.queue.length) nextQuestion();
    else if (st.round) showRoundSummary();
    else if (counts().done === st.items.length) showFinished();
    else if (st.roundNo === 0) startRound();
    else startRound();
  }

  // ---------------------------------------------------------------
  // Boot
  // ---------------------------------------------------------------
  function footer() {
    var f = document.getElementById("foot");
    clear(f);
    var msg;
    if (!sourceInfo) msg = "";
    else if (sourceInfo.source === "live") msg = VOCAB.length + " words, loaded live from the vocabulary sheet.";
    else if (sourceInfo.source === "cache") msg = VOCAB.length + " words. Could not reach the vocabulary sheet, so this is the copy saved " + new Date(sourceInfo.when).toLocaleDateString() + ".";
    else if (sourceInfo.source === "fallback-after-error") msg = VOCAB.length + " words. Could not reach the vocabulary sheet, so this is the copy saved with the website.";
    else msg = VOCAB.length + " words.";
    f.appendChild(el("span", { text: msg }));
    f.appendChild(el("span", { class: "muted", text: " Your progress is saved in this browser." }));
  }

  // Dark mode toggle (choice is remembered in this browser).
  (function () {
    var btn = document.getElementById("theme-toggle");
    function apply(t) {
      document.documentElement.setAttribute("data-theme", t);
      btn.textContent = t === "dark" ? "Light mode" : "Dark mode";
      btn.setAttribute("aria-pressed", t === "dark" ? "true" : "false");
    }
    apply(document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light");
    btn.addEventListener("click", function () {
      var t = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
      try { localStorage.setItem(STORE + "theme", t); } catch (e) {}
      apply(t);
    });
  })();

  document.title = CFG.siteTitle;
  document.getElementById("site-title").textContent = CFG.siteTitle;

  loadVocab().then(function (info) {
    sourceInfo = info;
    VOCAB = info.words;
    var stageSet = {}, listSet = {};
    VOCAB.forEach(function (w) { if (w.stage !== null) stageSet[w.stage] = true; listSet[w.list] = true; });
    STAGES = Object.keys(stageSet).map(Number).sort(function (a, b) { return a - b; });
    var order = ["main", "x"];
    LISTS = Object.keys(listSet).sort(function (a, b) {
      var ia = order.indexOf(a), ib = order.indexOf(b);
      if (ia < 0) ia = 99; if (ib < 0) ib = 99;
      return ia - ib || a.localeCompare(b);
    });
    initSelection();
    footer();
    window.addEventListener("hashchange", route);
    route();
  }).catch(function (err) {
    clear(app);
    app.appendChild(el("section", { class: "panel" }, [
      el("h1", { text: "Could not load the vocabulary" }),
      el("p", { text: "Please try again in a minute. If this keeps happening, tell your teacher." }),
      el("p", { class: "muted small", text: String(err && err.message || err) })
    ]));
  });

  // Exposed for tests.
  window.__latin = { checkTyped: checkTyped, englishVariants: englishVariants, latinVariants: latinVariants, parseCsv: parseCsv, rowsToWords: rowsToWords };
})();
