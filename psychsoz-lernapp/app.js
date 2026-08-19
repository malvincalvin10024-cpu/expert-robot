/* =========================================================================
   Psych/Soz Altfragen-Trainer
   Reines Vanilla JS, keine externen Abhaengigkeiten, laeuft per file://

   WICHTIG: Fragetexte, Antwortoptionen, Lernziele und Musterloesungen werden
   ausschliesslich ueber textContent gesetzt und niemals veraendert, gekuerzt
   oder umformatiert. Zeilenumbrueche bleiben via CSS (white-space: pre-line)
   erhalten.
   ========================================================================= */
(function () {
  'use strict';

  /* ------------------------------ Konstanten ----------------------------- */
  var LS = {
    results: 'psychsoz.results.v1',
    bookmarks: 'psychsoz.bookmarks.v1',
    struck: 'psychsoz.struck.v1',
    exams: 'psychsoz.disabledExams.v1',
    options: 'psychsoz.options.v1'
  };
  var UNVERIFIED_MARKER = 'von Claude ergänzt';
  var TXT_PASS_RATING = 6; // Selbstbewertung >= 6 gilt als "gekonnt"

  /* ------------------------------ Persistenz ----------------------------- */
  function load(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      if (raw === null) return fallback;
      var val = JSON.parse(raw);
      return (val === null || val === undefined) ? fallback : val;
    } catch (e) {
      return fallback;
    }
  }
  function save(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {
      /* z.B. privater Modus / voller Speicher: App laeuft trotzdem weiter */
    }
  }

  var store = {
    results: load(LS.results, {}),     // id -> {sel, correct, text, rating, ts}
    bookmarks: load(LS.bookmarks, []), // [id, ...]
    struck: load(LS.struck, {}),       // id -> ["A","C"]
    disabledExams: load(LS.exams, []), // [herkunft, ...]
    options: load(LS.options, { shuffle: false })
  };
  if (!store.options || typeof store.options !== 'object') store.options = { shuffle: false };

  function saveResults() { save(LS.results, store.results); }
  function saveBookmarks() { save(LS.bookmarks, store.bookmarks); }
  function saveStruck() { save(LS.struck, store.struck); }
  function saveExams() { save(LS.exams, store.disabledExams); }
  function saveOptions() { save(LS.options, store.options); }

  /* ------------------------------ Daten-Index ---------------------------- */
  var ALL = Array.isArray(window.QUESTIONS) ? window.QUESTIONS : QUESTIONS;
  var BY_ID = {};
  var TOPICS = [];   // Oberthemen in Reihenfolge des ersten Auftretens
  var EXAMS = [];    // Herkuenfte in Reihenfolge des ersten Auftretens
  (function indexData() {
    var seenT = {}, seenE = {};
    for (var i = 0; i < ALL.length; i++) {
      var q = ALL[i];
      BY_ID[q.id] = q;
      if (!seenT[q.oberthema]) { seenT[q.oberthema] = true; TOPICS.push(q.oberthema); }
      if (!seenE[q.herkunft]) { seenE[q.herkunft] = true; EXAMS.push(q.herkunft); }
    }
  })();

  /* ------------------------------ Hilfsfunktionen ------------------------ */
  function el(tag, opts, children) {
    var node = document.createElement(tag);
    opts = opts || {};
    for (var k in opts) {
      if (!Object.prototype.hasOwnProperty.call(opts, k)) continue;
      var v = opts[k];
      if (k === 'class') node.className = v;
      else if (k === 'text') node.textContent = v;
      else if (k === 'html') node.innerHTML = v;
      else if (k === 'on') { for (var ev in v) node.addEventListener(ev, v[ev]); }
      else if (k === 'data') { for (var d in v) node.dataset[d] = v[d]; }
      else if (k in node && k !== 'style' && k !== 'list') node[k] = v;
      else node.setAttribute(k, v);
    }
    if (children) {
      var list = Array.isArray(children) ? children : [children];
      for (var j = 0; j < list.length; j++) {
        var c = list[j];
        if (c === null || c === undefined || c === false) continue;
        node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
      }
    }
    return node;
  }
  function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }
  function pct(part, total) { return total > 0 ? Math.round((part / total) * 100) : 0; }
  function isUnverified(qOrHerkunft) {
    var h = typeof qOrHerkunft === 'string' ? qOrHerkunft : qOrHerkunft.herkunft;
    return h.indexOf(UNVERIFIED_MARKER) !== -1;
  }
  function shortExam(h) {
    // Nur fuer die Anzeige gekuerzt (Praefix "Psychologie / Soziologie - " entfaellt),
    // die Originalwerte bleiben in den Daten unveraendert.
    return h.replace(/^Psychologie \/ Soziologie\s*-\s*/, '');
  }
  function correctLetter(q) {
    return (q.richtige_antwort || '').charAt(0); // nur der erste Buchstabe zaehlt
  }
  function extraExplanation(q) {
    var raw = q.richtige_antwort || '';
    var idx = raw.indexOf('\n');
    if (idx === -1) return '';
    return raw.slice(idx).replace(/^\n+/, '');
  }
  function optionLetters(q) {
    if (!q.optionen) return [];
    return Object.keys(q.optionen); // Reihenfolge wie in der Quelldatei
  }

  /* ------------------------------ Statuslogik ---------------------------- */
  function res(id) { return store.results[id] || null; }
  function isAnswered(q) {
    var r = res(q.id);
    if (!r) return false;
    return q.typ === 'SC' ? typeof r.sel === 'string' : r.done === true;
  }
  function isCorrect(q) {
    var r = res(q.id);
    if (!r) return false;
    if (q.typ === 'SC') return r.correct === true;
    return r.rated === true && typeof r.rating === 'number' && r.rating >= TXT_PASS_RATING;
  }
  function isWrong(q) {
    var r = res(q.id);
    if (!r) return false;
    if (q.typ === 'SC') return r.correct === false;
    return r.done === true && r.rated === true && typeof r.rating === 'number' && r.rating < TXT_PASS_RATING;
  }
  function isBookmarked(id) { return store.bookmarks.indexOf(id) !== -1; }
  function toggleBookmark(id) {
    var i = store.bookmarks.indexOf(id);
    if (i === -1) store.bookmarks.push(id); else store.bookmarks.splice(i, 1);
    saveBookmarks();
  }
  function struckOf(id) { return store.struck[id] || []; }
  function toggleStruck(id, letter) {
    var arr = struckOf(id).slice();
    var i = arr.indexOf(letter);
    if (i === -1) arr.push(letter); else arr.splice(i, 1);
    if (arr.length) store.struck[id] = arr; else delete store.struck[id];
    saveStruck();
  }

  function examEnabled(h) { return store.disabledExams.indexOf(h) === -1; }
  function activeQuestions() {
    return ALL.filter(function (q) { return examEnabled(q.herkunft); });
  }
  function questionsOfTopic(topic) {
    return activeQuestions().filter(function (q) { return q.oberthema === topic; });
  }

  function statsFor(list) {
    var s = { total: list.length, done: 0, correct: 0, wrong: 0, open: 0,
              sc: 0, txt: 0, txtDone: 0, ratingSum: 0, ratingCount: 0 };
    for (var i = 0; i < list.length; i++) {
      var q = list[i];
      if (q.typ === 'SC') s.sc++; else s.txt++;
      if (isAnswered(q)) {
        s.done++;
        if (q.typ === 'TXT') {
          s.txtDone++;
          var r = res(q.id);
          if (r && r.rated === true && typeof r.rating === 'number') { s.ratingSum += r.rating; s.ratingCount++; }
        }
        if (isCorrect(q)) s.correct++;
        else if (isWrong(q)) s.wrong++;
      }
    }
    s.open = s.total - s.done;
    return s;
  }
  function wrongQuestions(list) {
    return list.filter(function (q) { return isWrong(q); });
  }

  function shuffled(list) {
    var a = list.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  /* ------------------------------ App-State ------------------------------ */
  var state = {
    view: 'themen',
    session: null,
    searchTerm: '',
    drafts: {}   // id -> {sel:'B'} bzw. {text:'...'} vor dem Bestaetigen
  };

  var view = document.getElementById('view');

  /* ------------------------------ Navigation ----------------------------- */
  function go(name) {
    state.view = name;
    if (name !== 'session' && name !== 'summary') state.session = null;
    render();
    window.scrollTo(0, 0);
    closeNav();
  }
  function closeNav() {
    document.body.classList.remove('nav-open');
    var scrim = document.getElementById('scrim');
    if (scrim) scrim.hidden = true;
  }

  document.getElementById('menuBtn').addEventListener('click', function () {
    document.body.classList.toggle('nav-open');
    var open = document.body.classList.contains('nav-open');
    document.getElementById('scrim').hidden = !open;
  });
  document.getElementById('scrim').addEventListener('click', function () {
    closeNav();
    this.hidden = true;
  });
  Array.prototype.forEach.call(document.querySelectorAll('[data-nav]'), function (btn) {
    btn.addEventListener('click', function () { go(btn.dataset.nav); });
  });

  document.getElementById('searchForm').addEventListener('submit', function (e) {
    e.preventDefault();
    state.searchTerm = document.getElementById('searchInput').value;
    go('suche');
  });

  /* ------------------------------ Modal ---------------------------------- */
  var modalBackdrop = document.getElementById('modalBackdrop');
  var modalConfirmCb = null;
  function askConfirm(title, text, confirmLabel, cb) {
    document.getElementById('modalTitle').textContent = title;
    document.getElementById('modalText').textContent = text;
    document.getElementById('modalConfirm').textContent = confirmLabel;
    modalConfirmCb = cb;
    modalBackdrop.hidden = false;
  }
  function closeModal() { modalBackdrop.hidden = true; modalConfirmCb = null; }
  document.getElementById('modalCancel').addEventListener('click', closeModal);
  document.getElementById('modalConfirm').addEventListener('click', function () {
    var cb = modalConfirmCb;
    closeModal();
    if (cb) cb();
  });
  modalBackdrop.addEventListener('click', function (e) { if (e.target === modalBackdrop) closeModal(); });

  /* ------------------------------ Fortschrittsbalken --------------------- */
  function progressBar(s) {
    var bar = el('div', { class: 'progress-bar' }, [
      el('span', { class: 'fill-correct', style: 'width:' + pct(s.correct, s.total) + '%' }),
      el('span', { class: 'fill-wrong', style: 'width:' + pct(s.wrong, s.total) + '%' }),
      el('span', { class: 'fill-txt', style: 'width:' + pct(Math.max(0, s.done - s.correct - s.wrong), s.total) + '%' })
    ]);
    return el('div', { class: 'progress' }, bar);
  }
  function legend() {
    return el('div', { class: 'legend' }, [
      el('span', {}, [el('i', { class: 'c' }), 'richtig']),
      el('span', {}, [el('i', { class: 'w' }), 'falsch']),
      el('span', {}, [el('i', { class: 't' }), 'bearbeitet (ohne Wertung)']),
      el('span', {}, [el('i', { class: 'o' }), 'offen'])
    ]);
  }

  /* ------------------------------ Sidebar-Update ------------------------- */
  function updateSidebar() {
    var act = activeQuestions();
    var s = statsFor(act);
    document.getElementById('sideFillCorrect').style.width = pct(s.correct, s.total) + '%';
    document.getElementById('sideFillWrong').style.width = pct(s.wrong, s.total) + '%';
    document.getElementById('sideFillTxt').style.width = pct(Math.max(0, s.done - s.correct - s.wrong), s.total) + '%';
    document.getElementById('sideStats').textContent =
      s.done + ' / ' + s.total + ' bearbeitet · ' + s.correct + ' richtig · ' + s.wrong + ' falsch';
    var enabled = EXAMS.filter(function (h) { return examEnabled(h); }).length;
    document.getElementById('sideExams').textContent =
      enabled + ' von ' + EXAMS.length + ' Klausuren aktiv · ' + act.length + ' Fragen im Pool';
    document.getElementById('bmCount').textContent = store.bookmarks.length ? String(store.bookmarks.length) : '';
    var wrongN = wrongQuestions(act).length;
    document.getElementById('wrongCount').textContent = wrongN ? String(wrongN) : '';

    Array.prototype.forEach.call(document.querySelectorAll('.navitem'), function (b) {
      b.classList.toggle('active', b.dataset.nav === state.view);
    });
  }

  /* ======================================================================
     Ansicht: Themenuebersicht
     ====================================================================== */
  function renderTopics() {
    var act = activeQuestions();
    var total = statsFor(act);

    view.appendChild(el('div', { class: 'page-head' }, [
      el('h1', { text: 'Lerneinheiten' }),
      el('p', { class: 'sub', text: 'Wähle eine Lerneinheit (Oberthema) und kreuze die zugehörigen Altfragen. ' +
        act.length + ' von ' + ALL.length + ' Fragen sind über die aktiven Klausuren verfügbar.' })
    ]));

    var overview = el('div', { class: 'card' }, [
      el('h2', { text: 'Gesamtfortschritt' }),
      progressBar(total),
      el('p', { class: 'side-stats', text:
        total.done + ' / ' + total.total + ' bearbeitet (' + pct(total.done, total.total) + ' %) · ' +
        total.correct + ' richtig · ' + total.wrong + ' falsch · ' + total.open + ' offen' }),
      legend()
    ]);
    view.appendChild(overview);

    if (!act.length) {
      view.appendChild(el('div', { class: 'empty' }, [
        el('p', { text: 'Es sind aktuell alle Klausuren deaktiviert – daher gibt es keine Fragen im Pool.' }),
        el('button', { class: 'btn', text: 'Zu den Klausuren-Einstellungen', on: { click: function () { go('einstellungen'); } } })
      ]));
      return;
    }

    var grid = el('div', { class: 'topic-grid' });
    TOPICS.forEach(function (topic) {
      var list = questionsOfTopic(topic);
      if (!list.length) return;
      var s = statsFor(list);
      var wrongN = wrongQuestions(list).length;

      var card = el('div', { class: 'topic-card' });
      card.appendChild(el('div', { class: 'topic-title', text: topic }));
      card.appendChild(el('div', { class: 'topic-meta' }, [
        el('span', { text: list.length + ' Fragen' }),
        el('span', { text: s.sc + ' SC · ' + s.txt + ' Freitext' })
      ]));
      card.appendChild(progressBar(s));
      card.appendChild(el('div', { class: 'topic-meta' }, [
        el('span', { text: s.done + '/' + s.total + ' bearbeitet' }),
        el('span', { text: s.correct + ' richtig' }),
        el('span', { text: s.wrong + ' falsch' })
      ]));

      var actions = el('div', { class: 'topic-actions' });
      actions.appendChild(el('button', {
        class: 'btn btn-small', text: 'Lernsession starten',
        on: { click: function (e) { e.stopPropagation(); startSession(list, topic, { type: 'thema', key: topic }); } }
      }));
      if (wrongN) {
        actions.appendChild(el('button', {
          class: 'btn btn-ghost btn-small', text: 'Falsche wiederholen (' + wrongN + ')',
          on: { click: function (e) {
            e.stopPropagation();
            startSession(wrongQuestions(list), 'Wiederholung: ' + topic, { type: 'thema-wdh', key: topic });
          } }
        }));
      }
      if (s.done) {
        actions.appendChild(el('button', {
          class: 'btn btn-ghost btn-small', text: 'Zurücksetzen',
          on: { click: function (e) {
            e.stopPropagation();
            askConfirm('Fortschritt zurücksetzen?',
              'Alle Ergebnisse, Selbstbewertungen und ausgeschlossenen Antwortoptionen der Lerneinheit „' + topic + '“ werden gelöscht. Lesezeichen bleiben erhalten.',
              'Zurücksetzen', function () { resetTopic(topic); render(); });
          } }
        }));
      }
      card.appendChild(actions);
      card.addEventListener('click', function () { startSession(list, topic, { type: 'thema', key: topic }); });
      grid.appendChild(card);
    });
    view.appendChild(grid);
  }

  function resetTopic(topic) {
    ALL.forEach(function (q) {
      if (q.oberthema === topic) { delete store.results[q.id]; delete store.struck[q.id]; }
    });
    saveResults(); saveStruck();
  }

  /* ======================================================================
     Session
     ====================================================================== */
  function startSession(list, title, origin, startId) {
    if (!list.length) return;
    var ordered = store.options.shuffle ? shuffled(list) : list.slice();
    state.session = {
      title: title,
      origin: origin || { type: 'frei', key: '' },
      ids: ordered.map(function (q) { return q.id; }),
      idx: 0,
      startedIds: ordered.map(function (q) { return q.id; })
    };
    if (startId !== undefined) {
      var p = state.session.ids.indexOf(startId);
      if (p >= 0) state.session.idx = p;
    }
    state.view = 'session';
    render();
    window.scrollTo(0, 0);
    closeNav();
  }

  function currentQuestion() {
    var se = state.session;
    if (!se) return null;
    return BY_ID[se.ids[se.idx]] || null;
  }
  function draft(id) {
    if (!state.drafts[id]) state.drafts[id] = {};
    return state.drafts[id];
  }

  function renderSession() {
    var se = state.session;
    var q = currentQuestion();
    if (!q) { go('themen'); return; }

    /* Kopf: Titel, Zaehler, Werkzeuge */
    var head = el('div', { class: 'session-head' }, [
      el('h1', { text: se.title }),
      el('span', { class: 'counter', text: 'Frage ' + (se.idx + 1) + ' von ' + se.ids.length })
    ]);
    view.appendChild(head);

    var bar = el('div', { class: 'session-progress' }, el('span', {
      style: 'width:' + pct(se.idx + 1, se.ids.length) + '%'
    }));
    view.appendChild(bar);

    var tools = el('div', { class: 'toolbar' }, [
      el('button', { class: 'btn btn-ghost btn-small', text: '← Übersicht', on: { click: function () { go('themen'); } } }),
      el('button', {
        class: 'btn btn-ghost btn-small',
        text: store.options.shuffle ? '🔀 Zufallsreihenfolge: an' : '🔀 Zufallsreihenfolge: aus',
        on: { click: function () {
          store.options.shuffle = !store.options.shuffle;
          saveOptions();
          var list = se.ids.map(function (i) { return BY_ID[i]; });
          var cur = se.ids[se.idx];
          se.ids = store.options.shuffle ? shuffled(list).map(function (x) { return x.id; })
                                         : list.slice().sort(function (a, b) { return a.id - b.id; }).map(function (x) { return x.id; });
          se.idx = Math.max(0, se.ids.indexOf(cur));
          render();
        } }
      }),
      el('div', { class: 'spacer' }),
      el('button', { class: 'btn btn-ghost btn-small', text: 'Zusammenfassung', on: { click: function () { state.view = 'summary'; render(); window.scrollTo(0, 0); } } })
    ]);
    view.appendChild(tools);

    view.appendChild(questionCard(q));

    /* Navigation unten */
    var nav = el('div', { class: 'qactions' }, [
      el('button', {
        class: 'btn btn-ghost', text: '← Vorherige', disabled: se.idx === 0,
        on: { click: function () { gotoIdx(se.idx - 1); } }
      }),
      el('div', { class: 'spacer' }),
      el('button', {
        class: 'btn btn-ghost',
        text: se.idx === se.ids.length - 1 ? 'Zur Zusammenfassung →' : 'Nächste →',
        on: { click: function () { nextStep(); } }
      })
    ]);
    view.appendChild(nav);
  }

  function gotoIdx(i) {
    var se = state.session;
    if (!se || i < 0 || i >= se.ids.length) return;
    se.idx = i;
    render();
    window.scrollTo(0, 0);
  }
  function nextStep() {
    var se = state.session;
    if (!se) return;
    if (se.idx === se.ids.length - 1) { state.view = 'summary'; render(); window.scrollTo(0, 0); }
    else gotoIdx(se.idx + 1);
  }

  /* --------------------------- Fragenkarte ------------------------------- */
  function questionCard(q) {
    var card = el('div', { class: 'card qcard' });

    /* Kopfzeile */
    var head = el('div', { class: 'qcard-head' });
    head.appendChild(el('span', { class: 'chip chip-type', text: q.typ === 'SC' ? 'Single Choice' : 'Freitext' }));
    head.appendChild(el('span', { class: 'chip', text: shortExam(q.herkunft) }));
    head.appendChild(el('span', { class: 'chip', text: 'ID ' + q.id }));
    if (isUnverified(q)) {
      head.appendChild(el('span', { class: 'chip chip-warn', title: q.herkunft, text: '⚠ Antwort nicht offiziell verifiziert' }));
    }
    var star = el('button', {
      class: 'star-btn' + (isBookmarked(q.id) ? ' on' : ''),
      title: isBookmarked(q.id) ? 'Lesezeichen entfernen (M)' : 'Frage merken (M)',
      text: isBookmarked(q.id) ? '★ Gemerkt' : '☆ Merken',
      on: { click: function () { toggleBookmark(q.id); render(); } }
    });
    head.appendChild(star);
    card.appendChild(head);

    /* Koerper */
    var body = el('div', { class: 'qbody' });
    body.appendChild(el('div', { class: 'qtext', text: q.frage }));

    if (q.typ === 'SC') renderSC(body, q);
    else renderTXT(body, q);

    card.appendChild(body);
    return card;
  }

  /* ------------------------------- SC ------------------------------------ */
  function renderSC(body, q) {
    var r = res(q.id);
    var answered = isAnswered(q);
    var right = correctLetter(q);
    var d = draft(q.id);
    var letters = optionLetters(q);

    var wrap = el('div', { class: 'options' });
    letters.forEach(function (L) {
      var struck = struckOf(q.id).indexOf(L) !== -1;
      var cls = 'option';
      if (answered) {
        if (L === right) cls += ' correct';
        else if (r && r.sel === L) cls += ' wrong';
      } else if (d.sel === L) {
        cls += ' selected';
      }
      if (struck) cls += ' struck';

      var children = [
        el('span', { class: 'letter', text: L }),
        el('span', { class: 'otext', text: q.optionen[L] })
      ];
      if (answered && L === right) children.push(el('span', { class: 'verdict c', text: 'RICHTIG' }));
      if (answered && r && r.sel === L && L !== right) children.push(el('span', { class: 'verdict w', text: 'DEINE ANTWORT' }));

      var optBtn = el('button', {
        class: cls, type: 'button', disabled: answered,
        on: { click: function () { if (answered) return; d.sel = (d.sel === L ? null : L); render(); } }
      }, children);

      var xBtn = el('button', {
        class: 'strike-btn' + (struck ? ' on' : ''), type: 'button',
        title: struck ? 'Ausschluss aufheben (Shift+' + L + ')' : 'Option gedanklich ausschließen (Shift+' + L + ')',
        'aria-label': 'Option ' + L + ' durchstreichen',
        text: '✕',
        on: { click: function (e) { e.stopPropagation(); toggleStruck(q.id, L); render(); } }
      });

      wrap.appendChild(el('div', { class: 'option-row' }, [optBtn, xBtn]));
    });
    body.appendChild(wrap);

    if (!answered) {
      body.appendChild(el('div', { class: 'qactions' }, [
        el('button', {
          class: 'btn', text: 'Bestätigen', disabled: !d.sel,
          on: { click: function () { confirmSC(q, d.sel); } }
        }),
        el('span', { class: 'hint-inline', text: d.sel ? 'Antwort ' + d.sel + ' ausgewählt – Enter bestätigt.' : 'Wähle eine Antwort (Tasten A–E). Mit ✕ bzw. Shift+Buchstabe streichst du Optionen durch.' })
      ]));
      return;
    }

    /* Auswertung */
    var ok = r.correct === true;
    var fb = el('div', { class: 'feedback ' + (ok ? 'ok' : 'bad') });
    fb.appendChild(el('div', { class: 'fb-title' }, [
      el('span', { text: ok ? '✓' : '✕' }),
      el('span', { text: ok ? 'Richtig beantwortet' : 'Leider falsch' })
    ]));
    fb.appendChild(el('p', {
      text: ok ? 'Deine Antwort ' + r.sel + ' ist korrekt.'
               : 'Deine Antwort: ' + r.sel + ' · Richtige Antwort: ' + right,
      class: 'no-margin'
    }));
    if (isUnverified(q)) {
      fb.appendChild(el('p', { class: 'hint-inline', text: 'Hinweis: Bei dieser Frage waren Antwortoptionen und Lösung im Original nicht enthalten – die Lösung ist nicht offiziell verifiziert.' }));
    }
    body.appendChild(fb);

    var extra = extraExplanation(q);
    if (extra) {
      body.appendChild(el('div', { class: 'explain' }, [
        el('h4', { text: 'Zusatzerklärung / Rechenweg' }),
        el('div', { class: 'pre', text: extra })
      ]));
    }

    body.appendChild(lernzielBox(q, !ok));
    body.appendChild(afterAnswerActions(q));
  }

  function confirmSC(q, letter) {
    if (!letter) return;
    store.results[q.id] = {
      sel: letter,
      correct: letter === correctLetter(q),
      ts: Date.now()
    };
    saveResults();
    render();
  }

  /* ------------------------------- TXT ----------------------------------- */
  function renderTXT(body, q) {
    var r = res(q.id);
    var answered = isAnswered(q);
    var d = draft(q.id);

    if (!answered) {
      var ta = el('textarea', {
        class: 'txt-area', placeholder: 'Deine Antwort … (wird lokal gespeichert)',
        value: typeof d.text === 'string' ? d.text : ''
      });
      ta.addEventListener('input', function () { d.text = ta.value; });
      body.appendChild(ta);
      body.appendChild(el('div', { class: 'qactions' }, [
        el('button', {
          class: 'btn', text: 'Bestätigen & Erwartungshorizont anzeigen',
          on: { click: function () { confirmTXT(q, ta.value); } }
        }),
        el('span', { class: 'hint-inline', text: 'Strg/Cmd + Enter bestätigt ebenfalls.' })
      ]));
      ta.addEventListener('keydown', function (e) {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); confirmTXT(q, ta.value); }
      });
      return;
    }

    /* Vergleich eigene Antwort <-> Musterloesung */
    var cmp = el('div', { class: 'compare' }, [
      el('div', { class: 'panel panel-own' }, [
        el('h4', { text: 'Deine Antwort' }),
        el('div', { class: 'pre', text: r.text && r.text.length ? r.text : '(keine Antwort eingegeben)' })
      ]),
      el('div', { class: 'panel panel-solution' }, [
        el('h4', { text: 'Erwartungshorizont / Musterlösung' }),
        el('div', { class: 'pre', text: q.richtige_antwort })
      ])
    ]);
    body.appendChild(cmp);

    if (isUnverified(q)) {
      body.appendChild(el('p', { class: 'hint-inline', text: 'Hinweis: Lösung im Original nicht enthalten – nicht offiziell verifiziert.' }));
    }

    /* Selbstbewertung 1-10 */
    var rating = typeof r.rating === 'number' ? r.rating : 5;
    var valBadge = el('span', { class: 'rating-value', text: String(rating) + ' / 10' });
    var slider = el('input', { type: 'range', min: '1', max: '10', step: '1', value: String(rating) });
    slider.addEventListener('input', function () {
      valBadge.textContent = slider.value + ' / 10';
    });
    slider.addEventListener('change', function () {
      var cur = res(q.id) || {};
      cur.rating = parseInt(slider.value, 10);
      cur.rated = true;
      cur.done = true;
      store.results[q.id] = cur;
      saveResults();
      /* Gezielte Aktualisierung statt Neuaufbau, damit der Slider den Fokus behaelt */
      hint.textContent = 'ab ' + TXT_PASS_RATING + ' gilt die Frage als „gekonnt“';
      var fresh = lernzielBox(q, cur.rating < TXT_PASS_RATING);
      lzBox.parentNode.replaceChild(fresh, lzBox);
      lzBox = fresh;
      updateSidebar();
    });
    var hint = el('span', { class: 'hint-inline', text: r.rated === true
      ? 'ab ' + TXT_PASS_RATING + ' gilt die Frage als „gekonnt“'
      : 'Slider bewegen, um die Bewertung zu speichern (ab ' + TXT_PASS_RATING + ' gilt die Frage als „gekonnt“)' });
    var box = el('div', { class: 'rating' }, [
      el('div', { class: 'rating-head' }, [
        el('strong', { text: 'Selbstbewertung deiner Antwort' }), valBadge,
        hint
      ]),
      slider,
      el('div', { class: 'rating-scale' }, [
        el('span', { text: '1 – gar nicht gewusst' }),
        el('span', { text: '10 – vollständig richtig' })
      ])
    ]);
    body.appendChild(box);

    var lzBox = lernzielBox(q, r.rated === true && typeof r.rating === 'number' && r.rating < TXT_PASS_RATING);
    body.appendChild(lzBox);
    body.appendChild(afterAnswerActions(q));
  }

  function confirmTXT(q, text) {
    var prev = res(q.id) || {};
    store.results[q.id] = {
      text: text,
      done: true,
      rating: typeof prev.rating === 'number' ? prev.rating : 5,
      rated: prev.rated === true,
      ts: Date.now()
    };
    saveResults();
    render();
  }

  /* --------------------- Lernziel & Aktionen danach ---------------------- */
  function lernzielBox(q, emphasise) {
    var box = el('div', { class: 'lernziel' + (emphasise ? ' repeat' : '') });
    box.appendChild(el('h4', { text: emphasise ? '⚠ Dieses Lernziel nochmal wiederholen' : 'Zugehöriges Lernziel' }));
    box.appendChild(el('p', { text: q.lernziel }));
    return box;
  }

  function afterAnswerActions(q) {
    return el('div', { class: 'qactions' }, [
      el('button', {
        class: 'btn', text: state.session && state.session.idx === state.session.ids.length - 1 ? 'Zur Zusammenfassung →' : 'Nächste Frage →',
        on: { click: function () { nextStep(); } }
      }),
      el('button', {
        class: 'btn btn-ghost', text: 'Frage zurücksetzen',
        on: { click: function () {
          delete store.results[q.id];
          delete state.drafts[q.id];
          saveResults();
          render();
        } }
      })
    ]);
  }

  /* ======================================================================
     Ansicht: Zusammenfassung einer Lerneinheit
     ====================================================================== */
  function renderSummary() {
    var se = state.session;
    if (!se) { go('themen'); return; }
    var list = se.startedIds.map(function (i) { return BY_ID[i]; });
    var s = statsFor(list);
    var wrongs = wrongQuestions(list);

    view.appendChild(el('div', { class: 'page-head' }, [
      el('h1', { text: 'Zusammenfassung' }),
      el('p', { class: 'sub', text: se.title })
    ]));

    var quote = s.correct + s.wrong > 0 ? pct(s.correct, s.correct + s.wrong) : 0;
    view.appendChild(el('div', { class: 'score-grid' }, [
      el('div', { class: 'score-tile' }, [el('div', { class: 'num', text: String(s.done) + '/' + s.total }), el('div', { class: 'lbl', text: 'bearbeitet' })]),
      el('div', { class: 'score-tile c' }, [el('div', { class: 'num', text: String(s.correct) }), el('div', { class: 'lbl', text: 'richtig' })]),
      el('div', { class: 'score-tile w' }, [el('div', { class: 'num', text: String(s.wrong) }), el('div', { class: 'lbl', text: 'falsch / unsicher' })]),
      el('div', { class: 'score-tile' }, [el('div', { class: 'num', text: quote + ' %' }), el('div', { class: 'lbl', text: 'Trefferquote' })]),
      el('div', { class: 'score-tile t' }, [el('div', { class: 'num', text: s.ratingCount ? (Math.round((s.ratingSum / s.ratingCount) * 10) / 10) + '' : '–' }), el('div', { class: 'lbl', text: 'Ø Selbstbewertung' })])
    ]));

    var card = el('div', { class: 'card' }, [el('h2', { text: 'Fortschritt dieser Session' }), progressBar(s), legend()]);
    view.appendChild(card);

    if (wrongs.length) {
      var goals = el('div', { class: 'card' }, [
        el('h2', { text: 'Lernziele zum Nacharbeiten (' + wrongs.length + ')' }),
        el('p', { class: 'sub', text: 'Diese Lernziele gehören zu den falsch bzw. schlecht bewerteten Fragen.' })
      ]);
      var seen = {};
      var ul = el('ul', { class: 'goal-list' });
      wrongs.forEach(function (q) {
        if (seen[q.lernziel]) return;
        seen[q.lernziel] = true;
        var li = el('li', {}, [el('div', { text: q.lernziel })]);
        var related = wrongs.filter(function (x) { return x.lernziel === q.lernziel; });
        li.appendChild(el('div', { class: 'gz-q', text: 'Betroffene Fragen: ' + related.map(function (x) { return 'ID ' + x.id; }).join(', ') }));
        ul.appendChild(li);
      });
      goals.appendChild(ul);
      goals.appendChild(el('button', {
        class: 'btn', text: 'Diese ' + wrongs.length + ' Fragen wiederholen',
        on: { click: function () { startSession(wrongs, 'Wiederholung: ' + se.title, se.origin); } }
      }));
      view.appendChild(goals);
    } else if (s.done === s.total) {
      view.appendChild(el('div', { class: 'card' }, [
        el('h2', { text: '🎉 Alles richtig!' }),
        el('p', { text: 'In dieser Session sind keine falsch beantworteten Fragen offen.' })
      ]));
    }

    view.appendChild(el('div', { class: 'qactions' }, [
      el('button', { class: 'btn btn-ghost', text: 'Zurück zur Session', on: { click: function () { state.view = 'session'; render(); } } }),
      el('button', { class: 'btn btn-ghost', text: 'Zur Themenübersicht', on: { click: function () { go('themen'); } } })
    ]));
  }

  /* ======================================================================
     Ansicht: Statistik-Dashboard
     ====================================================================== */
  function renderStats() {
    var act = activeQuestions();
    var total = statsFor(act);

    view.appendChild(el('div', { class: 'page-head' }, [
      el('h1', { text: 'Statistik' }),
      el('p', { class: 'sub', text: 'Alle Werte beziehen sich auf die aktuell aktivierten Klausuren.' })
    ]));

    view.appendChild(el('div', { class: 'score-grid' }, [
      el('div', { class: 'score-tile' }, [el('div', { class: 'num', text: String(total.total) }), el('div', { class: 'lbl', text: 'Fragen im Pool' })]),
      el('div', { class: 'score-tile' }, [el('div', { class: 'num', text: String(total.done) }), el('div', { class: 'lbl', text: 'bearbeitet' })]),
      el('div', { class: 'score-tile c' }, [el('div', { class: 'num', text: String(total.correct) }), el('div', { class: 'lbl', text: 'richtig' })]),
      el('div', { class: 'score-tile w' }, [el('div', { class: 'num', text: String(total.wrong) }), el('div', { class: 'lbl', text: 'falsch / unsicher' })]),
      el('div', { class: 'score-tile' }, [el('div', { class: 'num', text: (total.correct + total.wrong ? pct(total.correct, total.correct + total.wrong) : 0) + ' %' }), el('div', { class: 'lbl', text: 'Trefferquote' })]),
      el('div', { class: 'score-tile t' }, [el('div', { class: 'num', text: total.ratingCount ? (Math.round((total.ratingSum / total.ratingCount) * 10) / 10) + '' : '–' }), el('div', { class: 'lbl', text: 'Ø Selbstbewertung (Freitext)' })])
    ]));

    var byTopic = el('div', { class: 'card' }, [el('h2', { text: 'Fortschritt je Lerneinheit' }), legend()]);
    TOPICS.forEach(function (topic) {
      var list = questionsOfTopic(topic);
      if (!list.length) return;
      var s = statsFor(list);
      byTopic.appendChild(el('div', { class: 'stat-row' }, [
        el('div', { class: 'name', text: topic }),
        el('div', { class: 'bars' }, progressBar(s)),
        el('div', { class: 'nums', text: s.done + '/' + s.total + ' · ' + s.correct + ' ✓ · ' + s.wrong + ' ✕ · ' + pct(s.done, s.total) + ' %' }),
        el('button', { class: 'btn btn-ghost btn-small', text: 'Üben', on: { click: function () { startSession(list, topic, { type: 'thema', key: topic }); } } })
      ]));
    });
    view.appendChild(byTopic);

    var byExam = el('div', { class: 'card' }, [el('h2', { text: 'Fortschritt je Klausur' })]);
    EXAMS.forEach(function (h) {
      var list = ALL.filter(function (q) { return q.herkunft === h; });
      var s = statsFor(list);
      byExam.appendChild(el('div', { class: 'stat-row' }, [
        el('div', { class: 'name' }, [
          el('div', { text: shortExam(h) }),
          !examEnabled(h) ? el('small', { class: 'hint-inline', text: 'deaktiviert – nicht Teil der Lernsessions' }) : null
        ]),
        el('div', { class: 'bars' }, progressBar(s)),
        el('div', { class: 'nums', text: s.done + '/' + s.total + ' · ' + s.correct + ' ✓ · ' + s.wrong + ' ✕' })
      ]));
    });
    view.appendChild(byExam);
  }

  /* ======================================================================
     Ansicht: Gemerkte Fragen
     ====================================================================== */
  function renderBookmarks() {
    var list = store.bookmarks
      .map(function (id) { return BY_ID[id]; })
      .filter(function (q) { return !!q; });

    view.appendChild(el('div', { class: 'page-head' }, [
      el('h1', { text: 'Gemerkte Fragen' }),
      el('p', { class: 'sub', text: 'Mit ★ markierte Fragen – unabhängig vom Ergebnis. Deaktivierte Klausuren werden hier mit angezeigt, aber beim Start der Session herausgefiltert.' })
    ]));

    if (!list.length) {
      view.appendChild(el('div', { class: 'empty', text: 'Noch keine Fragen gemerkt. Nutze in einer Session den Stern (oder die Taste M).' }));
      return;
    }

    var playable = list.filter(function (q) { return examEnabled(q.herkunft); });
    view.appendChild(el('div', { class: 'toolbar' }, [
      el('button', {
        class: 'btn', text: 'Gemerkte Fragen üben (' + playable.length + ')', disabled: !playable.length,
        on: { click: function () { startSession(playable, 'Gemerkte Fragen', { type: 'bookmarks', key: '' }); } }
      }),
      el('button', {
        class: 'btn btn-ghost', text: 'Alle Lesezeichen entfernen',
        on: { click: function () {
          askConfirm('Alle Lesezeichen entfernen?', 'Alle ' + list.length + ' Lesezeichen werden gelöscht. Der Lernfortschritt bleibt erhalten.', 'Entfernen',
            function () { store.bookmarks = []; saveBookmarks(); render(); });
        } }
      })
    ]));

    view.appendChild(questionList(list, ''));
  }

  /* ======================================================================
     Ansicht: Wiederholungsmodus
     ====================================================================== */
  function renderWiederholung() {
    var act = activeQuestions();
    var wrongs = wrongQuestions(act);

    view.appendChild(el('div', { class: 'page-head' }, [
      el('h1', { text: 'Falsch beantwortete Fragen wiederholen' }),
      el('p', { class: 'sub', text: 'Enthält alle falsch beantworteten Single-Choice-Fragen sowie Freitextfragen mit einer Selbstbewertung unter ' + TXT_PASS_RATING + '.' })
    ]));

    if (!wrongs.length) {
      view.appendChild(el('div', { class: 'empty', text: 'Aktuell sind keine falsch beantworteten Fragen vorhanden. 👍' }));
      return;
    }

    view.appendChild(el('div', { class: 'toolbar' }, [
      el('button', {
        class: 'btn', text: 'Alle ' + wrongs.length + ' Fragen wiederholen',
        on: { click: function () { startSession(wrongs, 'Wiederholung: alle falschen Fragen', { type: 'wdh', key: '' }); } }
      })
    ]));

    var byTopic = el('div', { class: 'card' }, [el('h2', { text: 'Nach Lerneinheit' })]);
    TOPICS.forEach(function (topic) {
      var sub = wrongs.filter(function (q) { return q.oberthema === topic; });
      if (!sub.length) return;
      byTopic.appendChild(el('div', { class: 'stat-row' }, [
        el('div', { class: 'name', text: topic }),
        el('div', { class: 'nums', text: sub.length + ' falsch' }),
        el('button', {
          class: 'btn btn-ghost btn-small', text: 'Wiederholen',
          on: { click: function () { startSession(sub, 'Wiederholung: ' + topic, { type: 'thema-wdh', key: topic }); } }
        })
      ]));
    });
    view.appendChild(byTopic);

    view.appendChild(questionList(wrongs, ''));
  }

  /* ======================================================================
     Ansicht: Suche
     ====================================================================== */
  function renderSearch() {
    view.appendChild(el('div', { class: 'page-head' }, [
      el('h1', { text: 'Volltextsuche' }),
      el('p', { class: 'sub', text: 'Durchsucht Fragetext, Antwortoptionen, Lernziel, Lösung und Herkunft aller ' + ALL.length + ' Fragen.' })
    ]));

    var input = el('input', {
      type: 'search', class: 'txt-area', style: 'min-height:auto;',
      placeholder: 'Suchbegriff …', value: state.searchTerm
    });
    var resultBox = el('div', {});
    var form = el('form', { class: 'card' }, [input]);
    form.addEventListener('submit', function (e) { e.preventDefault(); });
    input.addEventListener('input', function () {
      state.searchTerm = input.value;
      document.getElementById('searchInput').value = input.value;
      drawResults();
    });
    view.appendChild(form);
    view.appendChild(resultBox);

    function drawResults() {
      clear(resultBox);
      var term = state.searchTerm.trim();
      if (term.length < 2) {
        resultBox.appendChild(el('div', { class: 'empty', text: 'Bitte mindestens 2 Zeichen eingeben.' }));
        return;
      }
      var needle = term.toLowerCase();
      var hits = ALL.filter(function (q) {
        var hay = q.frage + '\n' + q.lernziel + '\n' + q.oberthema + '\n' + q.herkunft + '\n' + (q.richtige_antwort || '');
        if (q.optionen) {
          for (var L in q.optionen) hay += '\n' + q.optionen[L];
        }
        return hay.toLowerCase().indexOf(needle) !== -1;
      });

      var bar = el('div', { class: 'toolbar' }, [
        el('span', { class: 'side-stats', text: hits.length + ' Treffer' })
      ]);
      var playable = hits.filter(function (q) { return examEnabled(q.herkunft); });
      if (playable.length) {
        bar.appendChild(el('button', {
          class: 'btn btn-small', text: 'Treffer als Session üben (' + playable.length + ')',
          on: { click: function () { startSession(playable, 'Suche: „' + term + '“', { type: 'suche', key: term }); } }
        }));
      }
      resultBox.appendChild(bar);

      if (!hits.length) {
        resultBox.appendChild(el('div', { class: 'empty', text: 'Keine Frage enthält „' + term + '“.' }));
        return;
      }
      resultBox.appendChild(questionList(hits.slice(0, 200), term));
      if (hits.length > 200) {
        resultBox.appendChild(el('p', { class: 'hint-inline', text: 'Es werden die ersten 200 Treffer angezeigt.' }));
      }
    }
    drawResults();
    input.focus();
  }

  /* Markiert Fundstellen, ohne den Originaltext zu veraendern (nur Hervorhebung). */
  function highlighted(text, term) {
    var frag = document.createDocumentFragment();
    if (!term) { frag.appendChild(document.createTextNode(text)); return frag; }
    var lower = text.toLowerCase(), needle = term.toLowerCase(), pos = 0;
    while (true) {
      var i = lower.indexOf(needle, pos);
      if (i === -1) { frag.appendChild(document.createTextNode(text.slice(pos))); break; }
      if (i > pos) frag.appendChild(document.createTextNode(text.slice(pos, i)));
      frag.appendChild(el('mark', { text: text.slice(i, i + term.length) }));
      pos = i + term.length;
    }
    return frag;
  }

  /* Gemeinsame Listendarstellung fuer Suche / Lesezeichen / Wiederholung */
  function questionList(list, term) {
    var card = el('div', { class: 'card' });
    list.forEach(function (q) {
      var dot = 'status-dot';
      if (isCorrect(q)) dot += ' c';
      else if (isWrong(q)) dot += ' w';
      else if (isAnswered(q)) dot += ' t';

      var qLine = el('div', { class: 'result-q' });
      qLine.appendChild(highlighted(q.frage, term));

      var meta = el('div', { class: 'result-meta' }, [
        el('span', { text: q.oberthema }),
        el('span', { text: shortExam(q.herkunft) }),
        el('span', { text: q.typ === 'SC' ? 'Single Choice' : 'Freitext' }),
        el('span', { text: 'ID ' + q.id }),
        isBookmarked(q.id) ? el('span', { text: '★ gemerkt' }) : null,
        !examEnabled(q.herkunft) ? el('span', { text: '⚠ Klausur deaktiviert' }) : null,
        isUnverified(q) ? el('span', { text: '⚠ nicht offiziell verifiziert' }) : null
      ]);

      var actions = el('div', {}, [
        el('button', {
          class: 'btn btn-ghost btn-small', text: 'Öffnen', disabled: !examEnabled(q.herkunft),
          title: examEnabled(q.herkunft) ? 'Frage in einer Session öffnen' : 'Klausur ist in den Einstellungen deaktiviert',
          on: { click: function () {
            var ctx = questionsOfTopic(q.oberthema);
            startSession(ctx, q.oberthema, { type: 'thema', key: q.oberthema }, q.id);
          } }
        })
      ]);

      card.appendChild(el('div', { class: 'result-item' }, [
        el('span', { class: dot }),
        el('div', { class: 'result-main' }, [qLine, meta]),
        actions
      ]));
    });
    return card;
  }

  /* ======================================================================
     Ansicht: Einstellungen (Klausuren, Optionen, Reset)
     ====================================================================== */
  function renderSettings() {
    view.appendChild(el('div', { class: 'page-head' }, [
      el('h1', { text: 'Klausuren & Optionen' }),
      el('p', { class: 'sub', text: 'Deaktivierte Klausuren werden aus allen Lerneinheiten, Sessions und Statistiken des Pools herausgefiltert – z. B. um sich eine Altklausur für einen Probedurchlauf aufzuheben.' })
    ]));

    var examCard = el('div', { class: 'card' }, [el('h2', { text: 'Klausuren (' + EXAMS.length + ')' })]);
    var toolbar = el('div', { class: 'toolbar' }, [
      el('button', { class: 'btn btn-ghost btn-small', text: 'Alle aktivieren', on: { click: function () { store.disabledExams = []; saveExams(); render(); } } }),
      el('button', { class: 'btn btn-ghost btn-small', text: 'Alle deaktivieren', on: { click: function () { store.disabledExams = EXAMS.slice(); saveExams(); render(); } } })
    ]);
    examCard.appendChild(toolbar);

    EXAMS.forEach(function (h) {
      var list = ALL.filter(function (q) { return q.herkunft === h; });
      var s = statsFor(list);
      var input = el('input', { type: 'checkbox', checked: examEnabled(h) });
      input.addEventListener('change', function () {
        var i = store.disabledExams.indexOf(h);
        if (input.checked) { if (i !== -1) store.disabledExams.splice(i, 1); }
        else if (i === -1) store.disabledExams.push(h);
        saveExams();
        render();
      });
      examCard.appendChild(el('div', { class: 'exam-row' }, [
        el('label', { class: 'switch' }, [input, el('span', { class: 'slider-ui' })]),
        el('div', { class: 'exam-name' }, [
          el('div', { text: shortExam(h) }),
          el('small', { text: list.length + ' Fragen · ' + s.done + ' bearbeitet · ' + s.correct + ' richtig' }),
          isUnverified(h) ? el('small', { text: '⚠ Antwortoptionen und Lösung im Original nicht enthalten' }) : null
        ]),
        el('span', { class: 'chip', text: examEnabled(h) ? 'aktiv' : 'deaktiviert' })
      ]));
    });
    view.appendChild(examCard);

    /* Optionen */
    var optCard = el('div', { class: 'card' }, [el('h2', { text: 'Lernoptionen' })]);
    var shuffleInput = el('input', { type: 'checkbox', checked: !!store.options.shuffle });
    shuffleInput.addEventListener('change', function () {
      store.options.shuffle = shuffleInput.checked;
      saveOptions();
      render();
    });
    optCard.appendChild(el('div', { class: 'opt-row' }, [
      el('label', { class: 'switch' }, [shuffleInput, el('span', { class: 'slider-ui' })]),
      el('div', { class: 'opt-name' }, [
        el('div', { text: 'Zufällige Reihenfolge' }),
        el('small', { text: 'Fragen innerhalb einer Lerneinheit gemischt statt in Original-Reihenfolge präsentieren.' })
      ])
    ]));
    view.appendChild(optCard);

    /* Reset */
    var danger = el('div', { class: 'card danger-zone' }, [
      el('h2', { text: 'Fortschritt zurücksetzen' }),
      el('p', { class: 'sub', text: 'Einzelne Lerneinheit oder alles auf einmal. Jede Aktion wird vorher bestätigt.' })
    ]);
    TOPICS.forEach(function (topic) {
      var list = ALL.filter(function (q) { return q.oberthema === topic; });
      var s = statsFor(list);
      danger.appendChild(el('div', { class: 'stat-row' }, [
        el('div', { class: 'name', text: topic }),
        el('div', { class: 'nums', text: s.done + '/' + s.total + ' bearbeitet' }),
        el('button', {
          class: 'btn btn-ghost btn-small', text: 'Zurücksetzen', disabled: !s.done,
          on: { click: function () {
            askConfirm('Fortschritt zurücksetzen?',
              'Ergebnisse und Selbstbewertungen der Lerneinheit „' + topic + '“ werden gelöscht.',
              'Zurücksetzen', function () { resetTopic(topic); render(); });
          } }
        })
      ]));
    });
    danger.appendChild(el('div', { class: 'qactions' }, [
      el('button', {
        class: 'btn btn-danger', text: 'Kompletten Fortschritt löschen',
        on: { click: function () {
          askConfirm('Wirklich alles zurücksetzen?',
            'Alle Ergebnisse, Selbstbewertungen, Lesezeichen und ausgeschlossenen Antwortoptionen aller Lerneinheiten werden gelöscht. Die Klausuren-Einstellungen bleiben erhalten.',
            'Alles löschen', function () {
              store.results = {}; store.struck = {}; store.bookmarks = [];
              state.drafts = {};
              saveResults(); saveStruck(); saveBookmarks();
              render();
            });
        } }
      })
    ]));
    view.appendChild(danger);
  }

  /* ======================================================================
     Render-Dispatcher
     ====================================================================== */
  function render() {
    clear(view);
    switch (state.view) {
      case 'session': renderSession(); break;
      case 'summary': renderSummary(); break;
      case 'stats': renderStats(); break;
      case 'bookmarks': renderBookmarks(); break;
      case 'wiederholung': renderWiederholung(); break;
      case 'suche': renderSearch(); break;
      case 'einstellungen': renderSettings(); break;
      default: state.view = 'themen'; renderTopics(); break;
    }
    updateSidebar();
  }

  /* ======================================================================
     Tastatur-Shortcuts
     ====================================================================== */
  document.addEventListener('keydown', function (e) {
    if (!modalBackdrop.hidden) {
      if (e.key === 'Escape') closeModal();
      return;
    }
    var tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (state.view !== 'session') return;

    var q = currentQuestion();
    if (!q) return;
    var key = e.key;

    if (key === 'ArrowRight') { e.preventDefault(); nextStep(); return; }
    if (key === 'ArrowLeft') { e.preventDefault(); gotoIdx(state.session.idx - 1); return; }
    if (key === 'm' || key === 'M') { e.preventDefault(); toggleBookmark(q.id); render(); return; }

    if (key === 'Enter') {
      e.preventDefault();
      if (!isAnswered(q)) {
        if (q.typ === 'SC') { var d = draft(q.id); if (d.sel) confirmSC(q, d.sel); }
      } else {
        nextStep();
      }
      return;
    }

    if (q.typ === 'SC' && /^[a-eA-E]$/.test(key)) {
      var L = key.toUpperCase();
      if (!q.optionen || !(L in q.optionen)) return;
      e.preventDefault();
      if (e.shiftKey) { toggleStruck(q.id, L); render(); return; }
      if (isAnswered(q)) return;
      var dr = draft(q.id);
      dr.sel = (dr.sel === L) ? null : L;
      render();
    }
  });

  /* ======================================================================
     Start
     ====================================================================== */
  render();
})();
