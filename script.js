var loadedTexts = {}; // filename -> text

var DEFAULT_STOPWORDS = [
  "the","and","a","an","of","to","in","is","it","that","this","for","on","with",
  "as","was","are","be","by","at","or","from","but","not","have","had","has",
  "he","she","they","we","you","i","his","her","him","their","them","its","my",
  "me","were","which","who","what","when","where","there","here","been","would",
  "could","should","will","shall","can","may","do","does","did","so","if","then",
  "than","too","very","just","into","out","up","down","over","under","again",
  "more","most","some","such","no","nor","only","own","same","other","these",
  "those","am","being","about","after","before","between","through","all","any",
  "each","few","because"
];

document.getElementById("stopwords").value = DEFAULT_STOPWORDS.join(" ");

document.getElementById("fileInput").addEventListener("change", function(e){
  var files = e.target.files;
  if (!files.length) return;
  var pending = files.length;
  for (var i=0;i<files.length;i++){
    (function(file){
      var r = new FileReader();
      r.onload = function(){
        loadedTexts[file.name] = String(r.result || "");
        pending--;
        if (pending===0) refreshFileList();
      };
      r.onerror = function(){
        loadedTexts[file.name] = "";
        pending--;
        if (pending===0) refreshFileList();
      };
      r.readAsText(file);
    })(files[i]);
  }
});

function refreshFileList(){
  var names = Object.keys(loadedTexts);
  var el = document.getElementById("fileList");
  if (!names.length){ el.textContent = "No files loaded yet."; return; }
  var total = 0;
  var lines = names.map(function(n){
    var chars = loadedTexts[n].length; total += chars;
    return "\u2713 " + n + "  (" + chars.toLocaleString() + " chars)";
  });
  lines.push("Total: " + total.toLocaleString() + " characters across " + names.length + " file(s).");
  el.innerHTML = lines.join("<br>");
}

function parseStopwords(){
  var raw = document.getElementById("stopwords").value;
  var parts = raw.split(/[\s,]+/);
  var set = {};
  for (var i=0;i<parts.length;i++){
    var w = parts[i].trim().toLowerCase();
    if (w) set[w] = true;
  }
  return set;
}

function parseLegend(){
  // returns array of {sym, thr} sorted descending by threshold
  var raw = document.getElementById("legendCfg").value;
  var rows = raw.split(/\n/);
  var out = [];
  for (var i=0;i<rows.length;i++){
    var line = rows[i].trim();
    if (!line) continue;
    var eq = line.lastIndexOf("=");
    if (eq === -1) continue;
    var sym = line.slice(0, eq).trim();
    var thr = parseInt(line.slice(eq+1).trim(), 10);
    if (sym === "" || isNaN(thr)) continue;
    out.push({sym: sym, thr: thr});
  }
  out.sort(function(a,b){ return b.thr - a.thr; });
  if (!out.length) out.push({sym:"*", thr:1});
  return out;
}

function symbolFor(count, legend){
  for (var i=0;i<legend.length;i++){
    if (count >= legend[i].thr) return legend[i].sym;
  }
  return legend[legend.length-1].sym;
}

function tokenize(text, opts){
  // Unicode-friendly-ish: keep letters, digits, apostrophes/hyphens inside words.
  var t = opts.lowercase ? text.toLowerCase() : text;
  // Replace anything that's not a word-ish char with a space.
  // \w covers ascii; also allow accented latin range.
  var cleaned = t.replace(/[^A-Za-z0-9\u00C0-\u024F'\-]+/g, " ");
  var tokens = cleaned.split(/\s+/);
  var out = [];
  for (var i=0;i<tokens.length;i++){
    var w = tokens[i].replace(/^['\-]+|['\-]+$/g, "");
    if (!w) continue;
    out.push(w);
  }
  return out;
}

function collectText(){
  var pieces = [];
  var names = Object.keys(loadedTexts);
  for (var i=0;i<names.length;i++) pieces.push(loadedTexts[names[i]]);
  var pasted = document.getElementById("pasteBox").value;
  if (pasted && pasted.trim()) pieces.push(pasted);
  return pieces.join("\n");
}

function shuffle(arr){
  for (var i=arr.length-1;i>0;i--){
    var j = Math.floor(Math.random()*(i+1));
    var tmp = arr[i]; arr[i]=arr[j]; arr[j]=tmp;
  }
  return arr;
}

function renderScatter(top, legend, opts){
  if (!top.length) return "(empty)";
  var maxCnt = top[0][1];
  var minCnt = top[top.length-1][1];

  // Build the list of tokens to place. Higher-frequency words get padded wider
  // and (optionally) get repeated a couple of times, so density reads visually.
  var toPlace = [];
  for (var i=0;i<top.length;i++){
    var word = top[i][0];
    var cnt = top[i][1];
    var sym = symbolFor(cnt, legend);
    // pad width scales 1..4 copies of the symbol on each side by frequency rank
    var frac = maxCnt > minCnt ? (cnt - minCnt) / (maxCnt - minCnt) : 1;
    var pad = 1 + Math.round(frac * 3);            // 1..4
    var wrap = repeat(sym, pad) + word + repeat(sym, pad);
    toPlace.push({text: wrap, w: cnt});
  }
  shuffle(toPlace);

  var W = opts.canvasW;
  // rows scale with how much we need to place; keep it roughly proportional
  var totalLen = 0;
  for (var i=0;i<toPlace.length;i++) totalLen += toPlace[i].text.length + 3;
  var rows = Math.max(6, Math.ceil(totalLen / (W * 0.55)));
  var H = Math.min(rows, 120);

  // grid of spaces
  var grid = [];
  for (var y=0;y<H;y++){
    var row = new Array(W);
    for (var x=0;x<W;x++) row[x] = " ";
    grid.push(row);
  }

  function fits(text, x, y){
    if (y < 0 || y >= H) return false;
    if (x < 0 || x + text.length > W) return false;
    // require a blank cell before and after too, so words don't touch
    for (var i=-1;i<=text.length;i++){
      var xi = x + i;
      if (xi < 0 || xi >= W) continue;
      if (grid[y][xi] !== " ") return false;
    }
    return true;
  }
  function place(text, x, y){
    for (var i=0;i<text.length;i++) grid[y][x+i] = text[i];
  }

  var placed = 0;
  for (var t=0;t<toPlace.length;t++){
    var text = toPlace[t].text;
    if (text.length > W) text = text.slice(0, W); // never break the grid
    var done = false;
    for (var tries=0; tries<80 && !done; tries++){
      var y = Math.floor(Math.random()*H);
      var maxX = Math.max(0, W - text.length);
      var x = Math.floor(Math.random()*(maxX+1));
      if (fits(text, x, y)){ place(text, x, y); placed++; done = true; }
    }
    // if random failed, scan for the first free spot so we don't silently drop it
    if (!done){
      for (var y=0; y<H && !done; y++){
        for (var x=0; x<=W-text.length && !done; x++){
          if (fits(text, x, y)){ place(text, x, y); placed++; done = true; }
        }
      }
    }
  }

  // trim fully-blank leading/trailing rows for a tidier block
  var lines = grid.map(function(r){ return r.join("").replace(/\s+$/,""); });
  while (lines.length && lines[0] === "") lines.shift();
  while (lines.length && lines[lines.length-1] === "") lines.pop();
  return lines.join("\n");
}

function repeat(s, n){ var o=""; for (var i=0;i<n;i++) o+=s; return o; }

function generate(){
  var status = document.getElementById("status");
  var cloud = document.getElementById("cloud");
  var text = collectText();

  if (!text || !text.trim()){
    status.innerHTML = "<span style='color:#cc0000'>No text loaded. Add a .txt file or paste something.</span>";
    cloud.textContent = "(nothing generated yet)";
    document.getElementById("legendOut").innerHTML = "&mdash;";
    document.getElementById("tableOut").innerHTML = "&mdash;";
    return;
  }

  var opts = {
    topN: Math.max(1, parseInt(document.getElementById("topN").value,10) || 40),
    minLen: Math.max(1, parseInt(document.getElementById("minLen").value,10) || 1),
    lowercase: document.getElementById("lowercase").checked,
    stripNums: document.getElementById("stripNums").checked,
    layout: document.getElementById("layout").value,
    canvasW: Math.max(20, parseInt(document.getElementById("canvasW").value,10) || 72)
  };
  var stops = parseStopwords();
  var legend = parseLegend();

  var tokens = tokenize(text, opts);
  var counts = {};
  for (var i=0;i<tokens.length;i++){
    var w = tokens[i];
    if (w.length < opts.minLen) continue;
    var key = opts.lowercase ? w.toLowerCase() : w;
    if (stops[key.toLowerCase()]) continue;
    if (opts.stripNums && /^[0-9]+$/.test(w)) continue;
    counts[key] = (counts[key]||0) + 1;
  }

  var entries = [];
  for (var k in counts) if (counts.hasOwnProperty(k)) entries.push([k, counts[k]]);
  if (!entries.length){
    status.innerHTML = "<span style='color:#cc0000'>No words left after filtering. Loosen the stopwords or min length.</span>";
    cloud.textContent = "(empty)";
    return;
  }

  entries.sort(function(a,b){ return b[1]-a[1] || (a[0]<b[0]?-1:1); });
  var top = entries.slice(0, opts.topN);

  status.innerHTML = "Counted <b>" + tokens.length.toLocaleString() + "</b> tokens, <b>" +
    entries.length.toLocaleString() + "</b> unique words. Showing top <b>" + top.length + "</b>.";

  if (opts.layout === "scatter"){
    cloud.textContent = renderScatter(top, legend, opts);
  } else if (opts.layout === "cloud"){
    var display = shuffle(top.slice());
    var out = [];
    for (var i=0;i<display.length;i++){
      var sym = symbolFor(display[i][1], legend);
      out.push(sym + display[i][0] + sym);
    }
    cloud.textContent = out.join("   ");
  } else {
    var lines = [];
    for (var i=0;i<top.length;i++){
      var sym = symbolFor(top[i][1], legend);
      var num = String(top[i][1]);
      while (num.length < 5) num = " " + num;
      lines.push(num + "  " + sym + top[i][0] + sym);
    }
    cloud.textContent = lines.join("\n");
  }

  // legend output
  var lg = ["<table class='wc'>"];
  for (var i=0;i<legend.length;i++){
    var next = (i+1<legend.length) ? legend[i+1].thr : null;
    var range = next !== null ? (legend[i].thr + " to " + (legend[i].thr>next? (legend[i].thr) : legend[i].thr) ) : "";
    var rng;
    if (i === 0) rng = "&ge; " + legend[i].thr;
    else rng = legend[i].thr + " &ndash; " + (legend[i-1].thr - 1);
    lg.push("<tr><td><b>" + esc(legend[i].sym) + "word" + esc(legend[i].sym) +
            "</b></td><td>count " + rng + "</td></tr>");
  }
  lg.push("</table>");
  document.getElementById("legendOut").innerHTML = lg.join("");

  // top words counts table
  var tbl = ["<table class='counts'><tr><th>#</th><th>Word</th><th>Count</th></tr>"];
  for (var i=0;i<top.length;i++){
    var word = top[i][0];
    var cnt = top[i][1];
    tbl.push("<tr><td class='num'>" + (i+1) +
             "</td><td>" + esc(word) +
             "</td><td class='num'>" + cnt + "</td></tr>");
  }
  tbl.push("</table>");
  document.getElementById("tableOut").innerHTML = tbl.join("");
}

function esc(s){ return s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;"); }

function resetDefaults(){
  document.getElementById("topN").value = 40;
  document.getElementById("minLen").value = 3;
  document.getElementById("lowercase").checked = true;
  document.getElementById("stripNums").checked = true;
  document.getElementById("layout").value = "cloud";
  document.getElementById("stopwords").value = DEFAULT_STOPWORDS.join(" ");
  document.getElementById("legendCfg").value = "### = 50\n** = 20\n* = 8\n~ = 3\n. = 1";
  document.getElementById("status").textContent = "Options reset.";
}
