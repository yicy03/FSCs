
/* =====================================================================
   IR-Interpretation - user interface
   ===================================================================== */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var state = { ir: null, raman: null, result: null };

  /* ---------------- file input ---------------- */
  var drop = $("drop"), fileInput = $("file");
  drop.onclick = function () { fileInput.click(); };
  ["dragenter", "dragover"].forEach(function (ev) {
    drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add("over"); });
  });
  ["dragleave", "drop"].forEach(function (ev) {
    drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove("over"); });
  });
  drop.addEventListener("drop", function (e) { handleFiles(e.dataTransfer.files); });
  fileInput.onchange = function (e) { handleFiles(e.target.files); };

  function handleFiles(list) {
    var files = [];
    for (var i = 0; i < list.length; i++) files.push(list[i]);
    if (!files.length) return;
    if ($("secondRole").value === "raman" && files.length > 1) {
      state.ir = files[0]; state.raman = files[1];
    } else {
      state.ir = files[0]; state.raman = files.length > 1 ? files[1] : null;
    }
    $("files").innerHTML = "IR: <b>" + state.ir.name + "</b>" +
      (state.raman ? " &nbsp; Raman: <b>" + state.raman.name + "</b>" : "");
    $("err").textContent = "";
    analyzeFiles();
  }

  function readFile(file, cb) {
    var fr = new FileReader();
    fr.onload = function () { cb(String(fr.result)); };
    fr.onerror = function () { $("err").textContent = "could not read " + file.name; };
    fr.readAsText(file);
  }

  function analyzeFiles() {
    readFile(state.ir, function (irText) {
      var ir;
      try {
        ir = parseSpectrum(irText, state.ir.name);
      } catch (e) {
        $("err").textContent = e.message;
        return;
      }
      if (state.raman) {
        readFile(state.raman, function (ramText) {
          var ram;
          try {
            ram = parseSpectrum(ramText, state.raman.name);
          } catch (e) {
            $("err").textContent = e.message;
            return;
          }
          run(ir, ram);
        });
      } else {
        run(ir, null);
      }
    });
  }

  function run(ir, ram) {
    var tol = parseFloat($("tol").value) || 6;
    try {
      state.result = analyzeSpectrum(ir.x, ir.y, "ir");
      if (ram) {
        /* the Raman spectrum is used to cross-check, per Table 12.1 */
        var ramRes = analyzeSpectrum(ram.x, ram.y, "raman");
        state.result.raman = ramRes;
        state.result.ramanNotes = ramanNotes(ir, ram);
      }
    } catch (e) {
      $("err").textContent = "analysis failed: " + e.message;
      return;
    }
    render();
  }

  /* the complementarity of the two effects (Mayo Table 12.1) */
  function ramanNotes(ir, ram) {
    var notes = [];
    var comp = KB.ir_raman_complementarity;
    var irPeaks = ir.x;
    function near(list, w, tol) {
      return list.some(function (v) { return Math.abs(v - w) <= tol; });
    }
    if (near(ram.x, 1647, 30))
      notes.push("A Raman line near 1647 cm^-1 supports a C=C group that may be " +
                 "weak or symmetry-forbidden in the IR (Table 12.1).");
    if (ram.x.some(function (v) { return v > 2100 && v < 2260; }))
      notes.push("A Raman line between 2100 and 2260 cm^-1 supports a C#C or C#N " +
                 "group, which is weak in the IR but always strong in the Raman " +
                 "(Table 12.1).");
    if (ram.x.some(function (v) { return v > 2550 && v < 2620; }))
      notes.push("A Raman line near 2565 cm^-1 supports an S-H group, which may not " +
                 "be seen in the IR at all (Table 12.1).");
    return notes;
  }

  /* ---------------- chart ---------------- */
  function drawChart(spec, peaks) {
    var cv = $("chart"), ctx = cv.getContext("2d");
    var dpr = window.devicePixelRatio || 1;
    var w = cv.clientWidth, h = cv.clientHeight;
    cv.width = w * dpr; cv.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    var xs = spec.x, ys = spec.y;
    var xmin = Math.min.apply(null, xs), xmax = Math.max.apply(null, xs);
    var ymin = Math.min.apply(null, ys), ymax = Math.max.apply(null, ys);
    var L = 46, R = 14, T = 14, B = 34;
    var X = function (v) { return L + (xmax - v) / (xmax - xmin) * (w - L - R); };
    var Y = function (v) { return h - B - (v - ymin) / ((ymax - ymin) || 1) * (h - T - B); };

    ctx.strokeStyle = "#d8d3e0"; ctx.fillStyle = "#6b7280";
    ctx.lineWidth = 1; ctx.font = "11px ui-monospace, Menlo, monospace";
    ctx.beginPath(); ctx.moveTo(L, T); ctx.lineTo(L, h - B); ctx.lineTo(w - R, h - B); ctx.stroke();
    for (var v = 4000; v >= 400; v -= 400) {
      if (v > xmax || v < xmin) continue;
      var x = X(v);
      ctx.beginPath(); ctx.moveTo(x, h - B); ctx.lineTo(x, h - B + 4); ctx.stroke();
      ctx.fillText(String(v), x - 14, h - B + 16);
    }
    ctx.fillText("wavenumber / cm-1", w - 150, h - 4);

    ctx.strokeStyle = "#7e22ce"; ctx.lineWidth = 1.3;
    ctx.beginPath();
    for (var i = 0; i < xs.length; i++) {
      var px = X(xs[i]), py = Y(ys[i]);
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.stroke();

    ctx.fillStyle = "#e74c3c";
    for (var k = 0; k < peaks.length; k++) {
      ctx.beginPath();
      ctx.arc(X(peaks[k].wavenumber), Y(peaks[k].intensity), 3, 0, 6.3);
      ctx.fill();
    }
  }

  /* ---------------- rendering ---------------- */
  function render() {
    var res = state.result;
    $("chartCard").classList.remove("hidden");
    $("findCard").classList.remove("hidden");
    $("assignCard").classList.remove("hidden");
    $("walkCard").classList.remove("hidden");

    drawChart({ x: res.spectrumX, y: res.spectrumY }, res.peaks);
    $("chartNote").textContent = res.n_peaks + " peaks detected in " +
      res.spectrumX.length + " points" +
      (res.raman ? "; a Raman spectrum was also supplied for cross-checking" : "");

    /* findings */
    var f = $("findings");
    if (!res.findings.length) {
      f.innerHTML = '<div class="none">No structural conclusions from the bands found.</div>';
    } else {
      f.innerHTML = res.findings.map(function (x) {
        var cls = x.confidence === "high" ? "" : (x.confidence === "low" ? "low" : "warn");
        return '<div class="finding ' + cls + '"><div class="topic">' + x.topic +
          ' <span class="conf">(' + x.confidence + ' confidence)</span></div><p>' +
          x.conclusion + "</p></div>";
      }).join("");
    }
    if (res.ramanNotes && res.ramanNotes.length) {
      f.innerHTML += res.ramanNotes.map(function (n) {
        return '<div class="finding warn"><div class="topic">Raman cross-check ' +
          '<span class="conf">(Table 12.1)</span></div><p>' + n + "</p></div>";
      }).join("");
    }

    /* assignments */
    var rowsPrimary = "", rowsPossible = "";
    res.assignments.forEach(function (a) {
      var prim = a.candidates.filter(function (c) { return !c.broad; });
      var poss = a.candidates.filter(function (c) { return c.broad; });
      var shape = a.shape && a.shape.shape && a.shape.shape !== "unknown"
        ? '<span class="meta">' + a.shape.shape + " band (FWHM " +
          (a.shape.width === null ? "?" : a.shape.width) + " cm-1)</span>" : "";
      function cell(c) {
        return '<div><strong style="color:#660874">' + c.name + "</strong>" +
          '<span class="meta">' + c.range + " cm-1 &middot; stated " +
          (c.statedIntensity || "?") + " &middot; measured " + c.measured + "</span>" +
          (c.note ? '<span class="meta">' + c.note + "</span>" : "") +
          (c.caution ? '<span class="caution">&#9888; ' + c.caution + "</span>" : "") +
          (c.source ? '<span class="src">source: ' + c.source + "</span>" : "") +
          "</div>";
      }
      var p = '<tr><td class="wn">' + a.wavenumber.toFixed(1) + "</td><td class=\"cand\">";
      if (prim.length) {
        p += prim.map(cell).join("") + shape;
      } else {
        p += '<span class="none">no reliable assignment</span>' + shape;
      }
      p += "</td></tr>";
      rowsPrimary += p;

      var q = '<tr><td class="wn">' + a.wavenumber.toFixed(1) + "</td><td class=\"cand\">";
      if (poss.length) q += poss.map(cell).join("");
      else q += '<span class="none">-</span>';
      q += "</td></tr>";
      rowsPossible += q;
    });
    $("tabPrimary").innerHTML =
      '<table><thead><tr><th style="width:90px">cm-1</th><th>Assignment</th></tr></thead><tbody>' +
      rowsPrimary + "</tbody></table>";
    $("tabPossible").innerHTML =
      '<table><thead><tr><th style="width:90px">cm-1</th><th>' +
      "Also possible &mdash; these are broad ranges, or bands the books say cannot " +
      "be identified from the IR alone</th></tr></thead><tbody>" +
      rowsPossible + "</tbody></table>";

    /* walkthrough */
    $("walkthrough").innerHTML = res.walkthrough.map(function (r) {
      var rows = r.bands.length ? r.bands.map(function (b) {
        return '<tr><td class="wn">' + b.wavenumber.toFixed(0) + "</td><td>" +
          b.relative.toFixed(2) + "</td><td>" + (b.shape || "") + "</td><td class=\"cand\">" +
          (b.assignments.length ? b.assignments.join(", ") : '<span class="none">unassigned</span>') +
          "</td></tr>";
      }).join("") :
        '<tr><td colspan="4" class="none">no bands in this region</td></tr>';
      return '<div class="region"><span class="rt">' + r.region + "</span>" +
        '<span class="rn">' + r.name + "</span>" +
        '<div class="rc">' + r.content + "</div>" +
        '<div class="rr">' + r.read + "</div>" +
        '<div class="rr"><strong>' + r.summary + '</strong></div>' +
        '<table><thead><tr><th>cm-1</th><th>rel</th><th>shape</th><th>assignment</th></tr></thead><tbody>' +
        rows + "</tbody></table></div>";
    }).join("");
  }

  /* tabs */
  var tabs = document.querySelectorAll(".tab");
  for (var i = 0; i < tabs.length; i++) {
    tabs[i].onclick = function () {
      for (var j = 0; j < tabs.length; j++) tabs[j].classList.remove("on");
      this.classList.add("on");
      $("tabPrimary").classList.toggle("hidden", this.dataset.tab !== "primary");
      $("tabPossible").classList.toggle("hidden", this.dataset.tab !== "possible");
    };
  }

  $("reset").onclick = function () {
    state.ir = state.raman = null; state.result = null;
    $("files").textContent = ""; $("err").textContent = "";
    fileInput.value = "";
    ["chartCard", "findCard", "assignCard", "walkCard"].forEach(function (id) {
      $(id).classList.add("hidden");
    });
  };

  /* ---------------- a built-in demo spectrum ---------------- */
  $("demo").onclick = function () {
    /* 1-hexene: the vinyl out-of-plane pair and the C=C, as in the book's
       worked answer for Ch. 15 Exercise 1 */
    var bands = [[3084, .45], [3000, .2], [1825, .1], [1647, .7], [1463, .85],
                 [1443, .6], [1385, .45], [994, .75], [910, .8]];
    var xs = [], ys = [];
    for (var w = 4000; w >= 400; w -= 1) {
      var v = 0.02;
      for (var b = 0; b < bands.length; b++) {
        var d = w - bands[b][0];
        v += bands[b][1] * (36 / (d * d + 36));
      }
      xs.push(w); ys.push(v);
    }
    state.ir = { name: "demo: 1-hexene" };
    state.raman = null;
    $("files").innerHTML = "IR: <b>demo: 1-hexene (synthetic)</b>";
    run({ x: xs, y: ys }, null);
  };

  window.addEventListener("resize", function () {
    if (state.result) drawChart({ x: state.result.spectrumX, y: state.result.spectrumY },
                               state.result.peaks);
  });
})();
