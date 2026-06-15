// Client logic: server-authoritative countdown (UX only), answer serialization,
// bail/flag, MSR tabs, and sortable tables. The server recomputes elapsed on submit.
(function () {
  "use strict";

  // --- Answer serialization (generic across all formats) ---------------------
  window.serializeAnswerArea = function (area) {
    var out = {};
    if (!area) return out;
    // checked radios + checkboxes
    area.querySelectorAll('input[type=radio]:checked, input[type=checkbox]:checked').forEach(function (el) {
      out[el.name] = coerce(el.value);
    });
    // selects with a non-empty value
    area.querySelectorAll('select').forEach(function (el) {
      if (el.value !== '') out[el.name] = coerce(el.value);
    });
    return out;
  };

  function coerce(v) {
    if (v === 'true') return true;
    if (v === 'false') return false;
    return v;
  }

  function fmt(sec) {
    sec = Math.max(0, Math.round(sec));
    var m = Math.floor(sec / 60);
    var s = sec % 60;
    return m + ':' + (s < 10 ? '0' : '') + s;
  }

  // --- Countdown / count-up --------------------------------------------------
  var timer = document.getElementById('timer');
  var qForm = document.getElementById('qForm');
  var readingForm = document.getElementById('readingForm');
  var submitted = false;

  function autoSubmit() {
    if (submitted) return;
    submitted = true;
    if (qForm) {
      // time expired -> submit whatever is selected (server marks it capped)
      qForm.requestSubmit ? qForm.requestSubmit() : qForm.submit();
    } else if (readingForm) {
      readingForm.requestSubmit ? readingForm.requestSubmit() : readingForm.submit();
    }
  }

  if (timer) {
    var mode = timer.getAttribute('data-mode');
    var start = Date.now();
    if (mode === 'down') {
      var cap = parseFloat(timer.getAttribute('data-cap')) || 0;
      var tick = function () {
        var remaining = cap - (Date.now() - start) / 1000;
        timer.textContent = fmt(remaining);
        timer.classList.toggle('warn', remaining <= cap * 0.33 && remaining > cap * 0.15);
        timer.classList.toggle('crit', remaining <= cap * 0.15);
        if (remaining <= 0) {
          timer.textContent = '0:00';
          clearInterval(iv);
          autoSubmit();
        }
      };
      tick();
      var iv = setInterval(tick, 250);
    } else {
      var up = function () {
        timer.textContent = fmt((Date.now() - start) / 1000);
      };
      up();
      setInterval(up, 1000);
    }
  }

  // --- Submit / bail / flag --------------------------------------------------
  if (qForm) {
    var answerField = document.getElementById('answerJson');
    var bailedField = document.getElementById('bailedField');
    var flaggedField = document.getElementById('flaggedField');
    var area = qForm.querySelector('.answer-area');

    qForm.addEventListener('submit', function () {
      if (answerField) {
        answerField.value = JSON.stringify(window.serializeAnswerArea(area));
      }
      submitted = true;
    });

    var bailBtn = document.getElementById('bailBtn');
    if (bailBtn) {
      bailBtn.addEventListener('click', function () {
        if (bailedField) bailedField.value = '1';
        qForm.requestSubmit ? qForm.requestSubmit(document.getElementById('submitBtn')) : qForm.submit();
      });
    }

    var flagBtn = document.getElementById('flagBtn');
    if (flagBtn) {
      flagBtn.addEventListener('click', function () {
        var on = flaggedField.value === '1';
        flaggedField.value = on ? '0' : '1';
        flagBtn.textContent = on ? '☆ Flag' : '★ Flagged';
      });
    }
  }

  // --- MSR tabs --------------------------------------------------------------
  document.querySelectorAll('#msrTabs .tab-btn').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var idx = btn.getAttribute('data-tab');
      document.querySelectorAll('#msrTabs .tab-btn').forEach(function (b) {
        b.classList.toggle('active', b === btn);
      });
      document.querySelectorAll('.tab-panel').forEach(function (p) {
        p.hidden = p.getAttribute('data-panel') !== idx;
      });
    });
  });

  // --- Sortable data tables --------------------------------------------------
  document.querySelectorAll('table.sortable th.sortable').forEach(function (th) {
    th.addEventListener('click', function () {
      var table = th.closest('table');
      var tbody = table.querySelector('tbody');
      var idx = parseInt(th.getAttribute('data-col'), 10);
      var rows = Array.prototype.slice.call(tbody.querySelectorAll('tr'));
      var asc = th.getAttribute('data-asc') !== 'true';
      rows.sort(function (a, b) {
        var av = a.children[idx].textContent.trim();
        var bv = b.children[idx].textContent.trim();
        var an = parseFloat(av), bn = parseFloat(bv);
        var cmp = (!isNaN(an) && !isNaN(bn)) ? an - bn : av.localeCompare(bv);
        return asc ? cmp : -cmp;
      });
      th.setAttribute('data-asc', asc ? 'true' : 'false');
      rows.forEach(function (r) { tbody.appendChild(r); });
    });
  });
})();
