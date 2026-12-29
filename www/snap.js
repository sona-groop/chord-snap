// SPDX-License-Identifier: AGPL-3.0-or-later
// Chord Snap: the app itself. It says what is on every page and what every key does, and gives back what
// must be played or said. The windows for Linux, Windows, Android and the web only show it.
// Copyright (C) 2026 Carol and Josh (jhdrummer3).
var CS = (function () {
"use strict";
var VERSION = "1.0.0", NAME = "Chord Snap", T = CST, Y = CSY, MAX = 32, MAXBEATS = 128, LOW = 48, KEYS = 36;
var clone = function (x) { return JSON.parse(JSON.stringify(x)); }, clamp = function (n, a, b) { return Math.max(a, Math.min(b, n)); };
var plural = function (n, w) { return n + " " + w + (n === 1 ? "" : "s"); }, cap = function (s) { return s[0].toUpperCase() + s.slice(1); };
var DEFAULTS = { talk: "auto", rate: 1, preview: true, duck: true, volume: 80, names: "names", large: false, contrast: false, ui: true };
function blank(name) { return { name: name, key: 0, mode: "major", tempo: 100, meter: 4, inst: "piano", style: "pulse", beat: "none", bass: true, mix: { chords: 80, bass: 80, drums: 80 }, chords: [] }; }
function tidyChord(c) {
  if (!c || typeof c !== "object") return null; var o = T.chord(0, "maj", clamp(Math.round(c.beats) || 4, 1, 16));
  if (Array.isArray(c.notes) && c.notes.length) { o.notes = c.notes.filter(function (n, i, a) { return n === Math.round(n) && n >= 24 && n <= 100 && a.indexOf(n) === i; }).sort(function (a, b) { return a - b; }).slice(0, 10); if (!o.notes.length) return null; }
  o.kind = T.KIND[c.kind] ? c.kind : o.notes ? null : "maj"; o.root = T.mod(Math.round(c.root) || 0, 12); o.inv = clamp(Math.round(c.inv === undefined ? -1 : c.inv), -1, 5); o.bass = c.bass === null || c.bass === undefined ? null : T.mod(Math.round(c.bass) || 0, 12); return turnFits(o);
}
var one = function (list, v, d) { return list.indexOf(v) >= 0 ? v : d; }, ids = function (l) { return l.map(function (x) { return x[0] || x.id; }); };
// Whatever is in the saved file, a loop that comes out of here can be played.
function tidyLoop(x, i) {
  var L = blank("Loop " + (i + 1)); if (!x || typeof x !== "object") return L;
  L.name = String(x.name || L.name).slice(0, 40); L.key = T.mod(Math.round(x.key) || 0, 12); L.mode = T.MODES[x.mode] ? x.mode : "major"; L.tempo = clamp(Math.round(x.tempo) || 100, 40, 240);
  L.inst = one(ids(Y.INSTRUMENTS), x.inst, "piano"); L.style = one(ids(Y.STYLES), x.style, "pulse"); L.beat = one(Y.BEATS.map(function (b) { return b.id; }), x.beat, "none"); L.bass = x.bass !== false; L.meter = one([3, 4], x.meter, 4);
  for (var k in L.mix) if (x.mix && x.mix[k] >= 0) L.mix[k] = clamp(Math.round(x.mix[k]), 0, 120);
  L.chords = fit((Array.isArray(x.chords) ? x.chords : []).map(tidyChord).filter(Boolean)); return L;
}
function fit(chords) { var out = [], b = 0; chords.forEach(function (c) { if (out.length < MAX && b + c.beats <= MAXBEATS) { out.push(c); b += c.beats; } }); return out; }
function newApp(stored, plat) {
  var st = stored && typeof stored === "object" ? stored : {}, S = Object.assign({}, DEFAULTS); for (var k in DEFAULTS) if (st.S && typeof st.S[k] === typeof DEFAULTS[k]) S[k] = st.S[k];
  var loops = Array.isArray(st.loops) && st.loops.length ? st.loops.map(tidyLoop) : [tidyLoop(Object.assign(blank("My first loop"), { chords: T.read("C Am F G").chords }), 0)];
  var G = { plat: plat || {}, S: S, first: !stored, store: null, loops: loops, cur: clamp(Math.round(st.cur) || 0, 0, loops.length - 1), train: st.train && typeof st.train === "object" ? st.train : {}, page: "loop", pv: 1, at: 0, from: null, clip: null, undo: [], redo: [], playing: null, ev: [], pick: { root: 0, i: 0 }, lib: { group: "Pop", i: 0, key: 0 }, mine: 0, dirty: true };
  save(G); return G;
}
function save(G) { G.store = { app: "chord-snap", v: 1, S: G.S, loops: G.loops, cur: G.cur, train: G.train }; G.dirty = true; }
// A chord of three notes cannot be turned over as often as one of five.
function turnFits(c) { if (c.kind) c.inv = Math.min(c.inv, T.KIND[c.kind].iv.length - 1); return c; }
// ---- Small helpers. Every one adds to G.ev, the list of what the window must do.
function out(G, e) { G.ev.push(e); }
function tell(G, text, urgent) { out(G, { say: text, urgent: !!urgent }); }
function blip(G, name) { if (G.S.ui) out(G, { ui: name }); }
function loop(G) { return G.page === "echo" && G.q ? G.q.mine : G.loops[G.cur]; }
function fl(L) { return T.flats(L.key, L.mode); }
function chordSay(G, c, L) {
  var n = cap(T.say(c, fl(L))), d = T.degree(c, L); if (!d || G.S.names === "names") return n;
  if (G.S.names === "numbers") return "The " + d + (c.kind === "maj" || c.kind === "min" ? "" : ", " + T.KIND[c.kind].say); return n + ", the " + d;
}
function go(G, page) { G.page = page; G.pv++; G.from = null; }
function range(G) { var a = G.at, b = G.from === null ? G.at : G.from, n = loop(G).chords.length; return [Math.min(a, b), Math.min(n, Math.max(a, b) + 1)]; }
// Before a change: keep how it was, for undo.
function mark(G) { if (G.page === "echo") return; G.undo.push({ cur: G.cur, L: clone(loop(G)), at: G.at }); if (G.undo.length > 80) G.undo.shift(); G.redo = []; }
function changed(G) { G.pv++; if (G.page !== "echo") save(G); if (G.playing && G.playing.of === "loop") { if (loop(G).chords.length) play(G, loop(G), "loop", true); else stop(G); } }
function play(G, L, of, keep) { G.playing = { of: of, L: L }; out(G, { play: clone(L), keep: !!keep }); }
function stop(G) { G.playing = null; out(G, { stop: true }); }
function hear(G, c, L, force) { if (!force && (!G.S.preview || G.playing)) return; if (G.playing) return; out(G, { notes: [[0, T.voicing(c), 1.6, 0.9]], inst: (L || loop(G)).inst }); }
function toggle(G) {
  if (G.playing) { stop(G); return; }
  if (G.page === "ready") { var r = readyLoop(G); play(G, r, "ready"); return; }
  if (G.page === "mine" && G.loops[G.mine]) { if (!G.loops[G.mine].chords.length) { tell(G, "This loop is empty."); return; } play(G, G.loops[G.mine], "mine"); return; }
  if (G.page === "echo") { if (!G.q.mine.chords.length) { tell(G, "You have no chords yet. Press H to hear the loop you are looking for."); return; } play(G, G.q.mine, "loop"); return; }
  if (G.page === "quiz") { ask(G); return; }
  if (!loop(G).chords.length) { tell(G, "There are no chords yet. Press a number from 1 to 7 to add one."); return; }
  play(G, loop(G), "loop");
}
// ---- The row of chords
function insert(G, list, where, how) {
  var L = loop(G), room = fit(L.chords.concat(list)).length - L.chords.length;
  if (!list.length) return false; if (room < list.length) { blip(G, "edge"); tell(G, "That does not fit. A loop has at most " + MAX + " chords and " + MAXBEATS + " beats."); return false; }
  mark(G); L.chords.splice.apply(L.chords, [where, 0].concat(clone(list))); G.at = where + list.length - 1; G.from = null; changed(G); if (how) blip(G, how); return true;
}
function addDegree(G, n, sevenths) { var L = loop(G), d = T.inKey(L.key, L.mode, sevenths)[n - 1], c = T.chord(d.root, d.kind, L.meter === 3 ? 3 : (L.chords[G.at] || L.chords[L.chords.length - 1] || { beats: 4 }).beats); if (insert(G, [c], Math.min(L.chords.length, G.at + 1))) { focus(G, "loop"); hear(G, c); } }
function focus(G, zone) { G.focus = zone; }
function edit(G, f, quiet) { var L = loop(G), c = L.chords[G.at]; if (!c) { blip(G, "edge"); return; } mark(G); f(c, L); turnFits(c); G.from = null; changed(G); focus(G, "loop"); if (!quiet) hear(G, c); }
function step(G, by) {
  var L = loop(G), c = L.chords[G.at];
  if (!c) { addDegree(G, by > 0 ? 1 : 5); return; }
  edit(G, function (c) {
    var list = T.inKey(L.key, L.mode).slice(0, 7), i = -1; list.forEach(function (d, k) { if (d.root === c.root) i = k; });
    var to = i >= 0 ? (i + by + 7) % 7 : null;
    // Not a chord of the key: go to the nearest one in that direction.
    if (to === null) { for (var s = 1; s < 12 && to === null; s++) list.forEach(function (d, k) { if (d.root === T.mod(c.root + s * by, 12)) to = k; }); }
    c.root = list[to].root; c.kind = c.kind && T.KIND[c.kind].iv.length === 4 && !c.notes ? T.inKey(L.key, L.mode, true)[to].kind : list[to].kind; c.notes = null; c.bass = null;
  });
}
function rows(G) { return Math.max(1, loop(G).chords.length + 1); }
function moveTo(G, i, extend) {
  var n = loop(G).chords.length, was = G.at; i = clamp(i, 0, extend ? Math.max(0, n - 1) : n);
  if (i === was && !extend) { blip(G, "edge"); focus(G, "loop"); return; }
  if (extend) { if (G.from === null) G.from = Math.min(was, Math.max(0, n - 1)); G.at = i; G.pv++; var r = range(G); tell(G, plural(r[1] - r[0], "chord") + " chosen."); }
  else { if (G.from !== null) { G.from = null; G.pv++; } G.at = i; }
  focus(G, "loop"); if (!extend && loop(G).chords[i]) hear(G, loop(G).chords[i]);
}
function copy(G, cut) {
  var L = loop(G), r = range(G), list = clone(L.chords.slice(r[0], r[1])); if (!list.length) { blip(G, "edge"); tell(G, "There is no chord here."); return; }
  G.clip = { chords: list, key: L.key, mode: L.mode, text: T.writeLoop(L, list) }; out(G, { clip: G.clip.text });
  var what = list.length === 1 ? T.say(list[0], fl(L)) : list.length === L.chords.length ? "the whole loop, " + plural(list.length, "chord") : plural(list.length, "chord");
  if (cut) { mark(G); L.chords.splice(r[0], r[1] - r[0]); G.at = Math.min(r[0], L.chords.length); G.from = null; changed(G); blip(G, "gone"); focus(G, "loop"); } else { blip(G, "copy"); G.pv++; }
  tell(G, (cut ? "Cut " : "Copied ") + what + ".");
}
function copyList(G, list, L, what) { G.clip = { chords: clone(list), key: L.key, mode: L.mode, text: T.writeLoop(L, list) }; out(G, { clip: G.clip.text }); blip(G, "copy"); tell(G, "Copied " + what + ". Go to your loop, and press Control V or the Paste button."); }
// text: what another program put on the clipboard, when the window could read it.
function paste(G, text, moved) {
  var L = loop(G), clip = G.clip, bad = [];
  if (text && (!clip || text.trim() !== clip.text.trim())) { var rd = T.read(text, L.meter === 3 ? 3 : 4); bad = rd.bad; if (rd.chords.length && bad.length < rd.chords.length) clip = { chords: rd.chords, key: rd.key, mode: rd.mode }; else if (!clip || rd.chords.length || bad.length) { blip(G, "edge"); tell(G, "There are no chords in what you copied. Chords look like this: C, A m, F, G 7."); return; } }
  if (!clip) { blip(G, "edge"); tell(G, "Nothing is copied yet. Copy a chord with Control C."); return; }
  if (G.page !== "loop" && G.page !== "echo") { go(G, "loop"); G.at = Math.min(G.at, G.loops[G.cur].chords.length); L = loop(G); }
  var by = moved && clip.key !== null && clip.key !== undefined ? T.mod(L.key - clip.key + 6, 12) - 6 : 0, list = clip.chords.map(function (c) { return by ? T.move(c, by) : c; }), empty = !L.chords.length;
  if (!insert(G, list, Math.min(L.chords.length, empty ? 0 : G.at + 1), "paste")) return;
  focus(G, "loop"); var said = list.length === 1 ? T.say(list[0], fl(L)) : plural(list.length, "chord");
  tell(G, "Pasted " + said + (by ? ", moved to " + T.keySay(L) : "") + "." + (bad.length ? " I could not read: " + bad.slice(0, 5).join(", ") + "." : ""));
}
function remove(G) { var L = loop(G), r = range(G); if (r[0] >= L.chords.length) { blip(G, "edge"); return; } var n = r[1] - r[0], name = T.say(L.chords[r[0]], fl(L)); mark(G); L.chords.splice(r[0], n); G.at = Math.min(r[0], Math.max(0, L.chords.length - (L.chords.length ? 1 : 0))); G.from = null; changed(G); blip(G, "gone"); focus(G, "loop"); tell(G, "Took away " + (n === 1 ? name : plural(n, "chord")) + "."); }
function shift(G, by) { var L = loop(G), r = range(G), n = r[1] - r[0]; if (n < 1 || r[0] >= L.chords.length || r[0] + by < 0 || r[1] + by > L.chords.length) { blip(G, "edge"); return; } mark(G); var part = L.chords.splice(r[0], n); L.chords.splice.apply(L.chords, [r[0] + by, 0].concat(part)); G.at += by; if (G.from !== null) G.from += by; changed(G); focus(G, "loop"); tell(G, "Moved to place " + (Math.min(G.at, G.from === null ? G.at : G.from) + 1) + "."); }
function undo(G, a, b, word) {
  if (G.page === "echo") return; var u = G[a].pop(); if (!u) { blip(G, "edge"); tell(G, "Nothing to " + word + "."); return; }
  if (u.gone) { G.loops.splice(u.cur, 0, u.L); G.cur = u.cur; } else { G[b].push({ cur: u.cur, L: clone(G.loops[u.cur] || u.L), at: G.at }); G.loops[u.cur] = u.L; G.cur = u.cur; }
  G.at = Math.min(u.at, G.loops[G.cur].chords.length); if (G.page !== "sound") { go(G, "loop"); focus(G, "loop"); } G.from = null; changed(G); tell(G, word === "undo" ? "Undone." : "Done again.");
}
function openLoop(G, i) { stop(G); G.cur = i; G.at = 0; save(G); go(G, "loop"); focus(G, "loop"); var L = loop(G); tell(G, L.name + ", " + T.keySay(L) + ", " + plural(L.chords.length, "chord") + "."); }
function freeName(G, base) { var n = base, k = 2; while (G.loops.some(function (l) { return l.name === n; })) n = base + " " + k++; return n; }
function addLoop(G, L, name) { if (G.loops.length >= 300) { tell(G, "You have 300 loops, and that is the most. Delete one first."); return false; } L.name = freeName(G, name || L.name); G.loops.push(L); G.undo = []; G.redo = []; openLoop(G, G.loops.length - 1); return true; }
function readyList(G) { return CSL.LOOPS.filter(function (l) { return l.group === G.lib.group; }); }
function fromReady(r, key) { var L = blank(r.name); L.key = key; L.mode = r.mode; L.tempo = r.tempo; L.style = r.style; L.beat = r.beat; L.inst = r.inst; L.meter = /^(waltz|six)$/.test(r.beat) || /:3/.test(r.text) ? 3 : 4; L.chords = T.roman(r.text, key); return L; }
function readyLoop(G) { return fromReady(readyList(G)[G.lib.i], G.lib.key); }
function readyChord(G) { return T.chord(G.pick.root, T.KINDS[G.pick.i].id, 4); }
// ---- The chord builder
function openBuild(G) { var L = loop(G), c = L.chords[G.at]; G.draft = { c: c ? clone(c) : T.chord(L.key, L.mode === "major" || L.mode === "mixolydian" ? "maj" : "min", L.meter === 3 ? 3 : 4), at: c ? G.at : null, k: 12, back: G.page }; if (G.draft.c.notes) G.draft.k = clamp(G.draft.c.notes[0] - LOW, 0, KEYS - 1); else G.draft.k = clamp(T.voicing(G.draft.c)[0] - LOW, 0, KEYS - 1); go(G, "build"); }
function draftNotes(G) { return T.voicing(G.draft.c); }
function toggleKey(G) {
  var D = G.draft, n = LOW + D.k, notes = draftNotes(G), i = notes.indexOf(n);
  if (i >= 0) notes.splice(i, 1); else { if (notes.length >= 10) { blip(G, "edge"); tell(G, "Ten notes is the most."); return; } notes.push(n); }
  notes.sort(function (a, b) { return a - b; }); var f = notes.length ? T.detect(notes) : null, L = G.loops[G.cur], c = D.c;
  c.notes = notes; c.kind = f ? f.kind : null; c.root = f ? f.root : notes.length ? T.mod(notes[0], 12) : c.root; c.bass = f ? f.bass : null; c.inv = -1;
  G.pv++; focus(G, "keys"); if (notes.length) out(G, { notes: [[0, notes, 1.6, 0.9]], inst: L.inst });
  tell(G, T.sayNote(n, fl(L)) + (i >= 0 ? " out. " : " in. ") + (notes.length ? cap(f ? "This is " + T.say(c, fl(L)) : T.noteList(notes, fl(L))) + "." : "No notes left."));
}
function pianoName(k, f) { return T.sayNote(k, f) + " " + ["low", "middle", "high"][Math.floor(k / 12)]; }
// ---- Ear training
var EX = [
  { id: "interval", name: "Intervals", what: "Two notes. How far apart are they?", levels: [["4", "7", "12"], ["3", "4", "5", "7", "12"], ["2", "3", "4", "5", "7", "9", "12"], ["1", "2", "3", "4", "5", "7", "8", "9", "11", "12"], ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12"]] },
  { id: "kind", name: "Kinds of chords", what: "One chord. What kind is it?", levels: [["maj", "min"], ["maj", "min", "dim", "aug"], ["maj", "min", "sus4", "sus2", "7"], ["7", "maj7", "m7", "maj", "min", "sus4"], ["7", "maj7", "m7", "m7b5", "dim7", "mmaj7", "6", "add9"]] },
  { id: "degree", name: "Chords in a key", what: "First you hear the key. Then one chord. Which number is it?", levels: [["1", "4", "5"], ["1", "4", "5", "6"], ["1", "2", "4", "5", "6"], ["1", "2", "3", "4", "5", "6"], ["1", "2", "3", "4", "5", "6", "7"]] },
  { id: "loop", name: "Name the loop", what: "Four chords. Which row of numbers is it?", levels: [["1 4 5 1", "1 5 6 4", "1 1 4 5"], ["1 5 6 4", "1 6 4 5", "6 4 1 5", "1 4 5 4"], ["1 5 6 4", "1 6 4 5", "6 4 1 5", "4 5 6 1", "1 4 1 5"], ["2 5 1 1", "1 6 2 5", "3 6 2 5", "1 5 6 4", "4 5 3 6", "1 3 4 5"], ["2 5 1 6", "1 6 2 5", "3 6 2 5", "4 5 3 6", "1 3 4 5", "1 2 4 5", "6 5 4 5", "1 3 6 4"]] },
  { id: "beat", name: "Drum beats", what: "One drum beat. Which one is it?", levels: [["rock", "waltz", "reggae"], ["rock", "pop", "ballad", "waltz"], ["rock", "shuffle", "funk", "country", "waltz"], ["swing", "shuffle", "bossa", "funk", "hiphop", "reggae"], ["rock", "pop", "ballad", "shuffle", "swing", "funk", "hiphop", "country", "reggae", "bossa", "waltz", "six"]] },
  { id: "echo", name: "Play it back", what: "Hear a loop. Then build the same loop yourself.", levels: [["2"], ["3"], ["4"], ["4"], ["6"]] }
];
var INTERVALS = { 1: "minor second", 2: "major second", 3: "minor third", 4: "major third", 5: "fourth", 6: "tritone", 7: "fifth", 8: "minor sixth", 9: "major sixth", 10: "minor seventh", 11: "major seventh", 12: "octave" };
function ex(id) { return EX.filter(function (e) { return e.id === id; })[0]; }
function rec(G, id) { var r = G.train[id]; if (!r || typeof r !== "object" || !(r.level >= 1 && r.level <= 5) || !Array.isArray(r.last) || !r.miss || !(r.right >= 0) || !(r.total >= 0)) r = G.train[id] = { level: 1, right: 0, total: 0, last: [], miss: {} }; return r; }
function answerName(id, a) { return id === "interval" ? cap(INTERVALS[a]) : id === "kind" ? cap(T.KIND[a].say) : id === "degree" ? "The " + a : id === "beat" ? Y.beatOf(a).name : a.split(" ").join(", "); }
var rnd = function (n) { return Math.floor(Math.random() * n); };
function pickOne(G, id, list, last) { var r = rec(G, id), bag = []; list.forEach(function (a) { if (a === last && list.length > 2 && rnd(3)) return; for (var i = 0; i < 1 + Math.min(4, r.miss[a] || 0); i++) bag.push(a); }); return bag[rnd(bag.length)]; }
function newQuestion(G, id) {
  var e = ex(id), r = rec(G, id), list = e.levels[r.level - 1], q = { ex: id, key: rnd(12), list: list, done: false, given: null, n: (G.q && G.q.ex === id ? G.q.n : 0) + 1 };
  if (id === "echo") {
    var many = parseInt(list[0], 10), L = blank("What you built"); L.key = q.key; L.mode = r.level >= 3 && rnd(3) === 0 ? "minor" : "major"; L.tempo = 92; L.style = "held"; L.bass = true; L.beat = "click";
    var from = [[1, 4, 5], [1, 4, 5, 6], [1, 2, 4, 5, 6], [1, 2, 3, 4, 5, 6], [1, 2, 3, 4, 5, 6]][r.level - 1], fam = T.inKey(L.key, L.mode, false), row = []; for (var i = 0; i < many; i++) { var opts = from.filter(function (d) { return d !== row[i - 1]; }); row.push(i === 0 && r.level < 4 ? 1 : opts[rnd(opts.length)]); }
    q.mine = L; q.want = Object.assign(clone(L), { name: "The loop", chords: row.map(function (d) { return T.chord(fam[d - 1].root, fam[d - 1].kind, 4); }) }); G.at = 0;
  } else { q.a = pickOne(G, id, list, G.q && G.q.ex === id ? G.q.a : null); q.base = 52 + rnd(13); q.down = r.level >= 3 && rnd(2) === 1; }
  G.q = q; go(G, id === "echo" ? "echo" : "quiz"); if (id === "echo") focus(G, "loop"); var from = G.ev.length; ask(G);
  // The first time, it waits until the page and the button are said.
  G.ev.slice(from).forEach(function (e) { if (e.notes || e.play) e.late = true; });
}
function questionLoop(q, a) { var L = blank("Question"); L.tempo = 112; L.style = "held"; L.bass = true; L.key = q.key; if (q.ex === "beat") { L.beat = a; L.tempo = { ballad: 72, reggae: 76, six: 60, hiphop: 88, swing: 132, bossa: 120, funk: 104, country: 120, waltz: 132 }[a] || 112; L.meter = Y.beatOf(a).steps === 12 ? 3 : 4; L.mix.chords = 0; L.mix.bass = 0; L.chords = [T.chord(0, "maj", L.meter * 2)]; } else { var f = T.inKey(q.key, "major"); L.chords = a.split(" ").map(function (d) { var c = f[d - 1]; return T.chord(c.root, c.kind, 2); }); } return L; }
// Plays the question, or another answer to compare.
function ask(G, other) {
  var q = G.q, a = other || q.a; if (!q) return; if (G.playing) stop(G);
  if (q.ex === "echo") { play(G, q.want, "want"); return; }
  if (q.ex === "interval") { var n = parseInt(a, 10), lo = q.down ? q.base + n : q.base, hi = q.down ? q.base : q.base + n; out(G, { notes: [[0, [lo], 0.8], [0.8, [hi], 1.1], [2.1, [Math.min(lo, hi), Math.max(lo, hi)], 1.4, 0.8]], inst: "piano" }); }
  else if (q.ex === "kind") { var v = T.KIND[a].iv.map(function (x) { return q.base + x; }), l = [[0, v, 1.7]]; v.forEach(function (x, i) { l.push([2 + i * 0.32, [x], 0.6, 0.8]); }); out(G, { notes: l, inst: "piano" }); }
  else if (q.ex === "degree") { var f = T.inKey(q.key, "major"), pr = null, seq = [1, 4, 5, 1].map(function (d) { return d; }).concat([0, parseInt(a, 10)]), at = 0, list = []; seq.forEach(function (d) { if (!d) { at += 0.7; return; } pr = T.voicing(T.chord(f[d - 1].root, f[d - 1].kind), pr); var last = seq.indexOf(0) >= 0 && list.length === 4; list.push([at, pr.concat([T.bassOf(f[d - 1].bass === undefined ? T.chord(f[d - 1].root, "maj") : f[d - 1])]), last ? 1.9 : 0.55, last ? 0.95 : 0.65]); at += 0.6; }); out(G, { notes: list, inst: "piano" }); }
  else play(G, questionLoop(q, a), "question");
}
function score(G, ok) {
  var q = G.q, r = rec(G, q.ex), e = ex(q.ex), up = ""; r.total++; if (ok) r.right++; r.last.push(ok ? 1 : 0); if (r.last.length > 10) r.last.shift();
  if (q.a) r.miss[q.a] = ok ? Math.max(0, (r.miss[q.a] || 0) - 1) : (r.miss[q.a] || 0) + 2;
  var good = r.last.reduce(function (a, b) { return a + b; }, 0), need = q.ex === "echo" ? 4 : 8;
  if (ok && r.level < e.levels.length && r.last.length >= need && good >= need && r.last.slice(-3).indexOf(0) < 0) { r.level++; r.last = []; up = " Well done. You go up to level " + r.level + "."; }
  save(G); return up;
}
function answer(G, i) {
  var q = G.q, a = q.list[i]; if (!a || q.done) return; if (G.playing) stop(G); q.done = true; q.given = a; var ok = a === q.a, up = score(G, ok); blip(G, up ? "done" : ok ? "right" : "wrong"); G.pv++;
  q.result = (ok ? "Right. " + answerName(q.ex, q.a) + "." : "Not this time. You said " + answerName(q.ex, a) + ". It was " + answerName(q.ex, q.a) + ".") + up; tell(G, q.result, true);
}
function check(G) {
  var q = G.q, A = q.want.chords, B = q.mine.chords, good = 0, first = -1; if (!B.length) { tell(G, "Build your loop first. 1 to 7 adds a chord."); return; } if (G.playing) stop(G);
  A.forEach(function (c, i) { if (B[i] && B[i].kind === c.kind && B[i].root === c.root) good++; else if (first < 0) first = i; }); var ok = good === A.length && B.length === A.length; q.tries = (q.tries || 0) + 1;
  if (ok) { var up = q.done ? "" : score(G, q.tries <= 3 && !q.shown); q.done = true; blip(G, up ? "done" : "right"); q.result = "Right. " + (A.length === 2 ? "Both" : "All " + A.length) + " chords are the same." + up; }
  else { blip(G, "wrong"); q.result = good + " of " + A.length + " are right." + (first < 0 ? " You have too many chords." : B[first] ? " Listen to chord " + (first + 1) + " again." : " There are more chords to add."); if (first >= 0) G.at = Math.min(first, B.length); }
  G.pv++; tell(G, q.result, true);
}
// ---- What is on each page
var btn = function (label, act, key, main, desc) { return { t: "button", label: label, act: act, key: key || null, main: !!main, desc: desc || null }; };
var choose = function (label, act, value, options) { return { t: "choose", label: label, act: act, value: value, options: options }; };
function noteOptions(f) { var o = []; for (var i = 0; i < 12; i++) o.push([i, cap(T.sayNote(i, f))]); return o; }
function stripItem(G, L, label) {
  var f = fl(L), r = G.from === null ? null : range(G), cells = L.chords.map(function (c, i) { return { label: chordSay(G, c, L) + (c.beats === 4 ? "" : ", " + plural(c.beats, "beat")) + ", " + (i + 1) + " of " + L.chords.length + (r && i >= r[0] && i < r[1] ? ", chosen" : ""), text: T.sym(c, f).replace(/^\{.*\}$/, "Own"), sub: G.S.names === "names" ? plural(c.beats, "beat") : T.degree(c, L), sel: !!(r && i >= r[0] && i < r[1]) }; });
  cells.push({ label: L.chords.length ? "End of the loop. An empty place" : "An empty place. Press 1 to 7, or Up, to add a chord", text: "+", sub: "add" });
  return { t: "zone", id: "loop", label: label, cells: cells, cur: Math.min(G.at, L.chords.length), wrap: 8 };
}
function view(G) {
  var L = loop(G), f = fl(L), v = { id: G.page, title: "", lines: [], items: [] }, I = v.items, playing = !!G.playing, back = function (where) { v.back = "page:" + (where || "loop"); I.push(btn("Escape. Back", v.back, "escape")); };
  var pl = function (what) { return btn(playing ? "P. Stop" : "P. Play " + (what || "the loop"), "play", "p", !playing); };
  if (G.page === "loop") {
    v.title = L.name; v.lines = [cap(T.keySay(L)) + ", tempo " + L.tempo + ", " + Y.INSTRUMENTS.filter(function (x) { return x[0] === L.inst; })[0][1].toLowerCase() + ", " + (L.beat === "none" ? "no drums" : Y.beatOf(L.beat).name.toLowerCase()) + ". " + plural(L.chords.length, "chord") + ", " + plural(Math.round(Y.seconds(L)), "second") + ".", "Arrows: Left and Right to move, Up and Down to change. 1 to 7 adds a chord. Space plays. Tab goes to the buttons."];
    I.push(stripItem(G, L, "Your chords"));
    I.push({ t: "row", label: "Change the chord", items: [btn("Change up", "up"), btn("Change down", "down"), btn("Shorter", "shorter"), btn("Longer", "longer"), btn("Copy", "copy"), btn("Cut", "cut"), btn("Paste", "paste"), btn("Take away", "remove"), btn("Undo", "undo")] });
    I.push(pl()); I.push(btn("E. Build or change this chord", "build", "e")); I.push(btn("C. Ready-made chords", "page:chords", "c")); I.push(btn("R. Ready-made loops", "page:ready", "r"));
    I.push(btn("S. Sound, key, speed and drums", "page:sound", "s")); I.push(btn("T. Type or paste chords as words", "page:type", "t")); I.push(btn("O. My loops, and a new loop", "page:mine", "o")); I.push(btn("X. Save as sound or MIDI", "page:export", "x")); I.push(btn("Y. Train your ear", "page:train", "y")); I.push(btn("Settings", "page:settings")); I.push(btn("F1. Help", "page:help", "f1"));
    if (G.plat.canQuit) I.push(btn("Q. Quit", "quit", "q"));
  } else if (G.page === "build") {
    var D = G.draft, c = D.c, ns = draftNotes(G), own = !!c.notes, kinds = T.KINDS.map(function (k) { return [k.id, cap(k.say)]; }); if (!c.kind) kinds.unshift(["own", "Your own"]);
    v.title = "Chord builder"; v.lines = [cap(T.say(c, f)) + ". " + (c.kind ? "Notes: " + T.noteList(ns, f, c) + "." : ns.length ? "" : "No notes."), "On the piano keys, Left and Right move, and Enter puts a note in or takes it out."];
    I.push(choose("Starts on", "b:root", c.root, noteOptions(f))); I.push(choose("Kind", "b:kind", c.kind || "own", kinds));
    if (!own) { var invs = [[-1, "Smooth, close to the chord before"]]; T.KIND[c.kind].iv.forEach(function (x, i) { invs.push([i, (i ? "Turned over, " : "") + T.spell(c, T.mod(c.root + x, 12), f) + " at the bottom"]); }); I.push(choose("Order of the notes", "b:inv", c.inv, invs)); }
    I.push(choose("Bass note", "b:bass", c.bass === null ? "same" : c.bass, [["same", "The same as the chord"]].concat(noteOptions(f)))); I.push(choose("Length", "b:beats", c.beats, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16].map(function (n) { return [n, plural(n, "beat")]; })));
    var cells = []; for (var k = 0; k < KEYS; k++) { var on = ns.indexOf(LOW + k) >= 0; cells.push({ label: pianoName(k, f) + (on ? ", in the chord" : ""), text: T.noteName(k, f), sel: on, black: [1, 3, 6, 8, 10].indexOf(k % 12) >= 0 }); }
    I.push({ t: "zone", id: "keys", label: "Piano keys", cells: cells, cur: D.k, wrap: 12 });
    I.push(btn("H. Hear it", "b:hear", "h")); if (D.at !== null) I.push(btn("K. Keep it, in place of the old chord", "b:keep", "k", true)); I.push(btn("A. Add it as a new chord", "b:add", "a", D.at === null)); I.push(btn("C. Copy it", "b:copy", "c")); back();
  } else if (G.page === "chords") {
    var pf = f; v.title = "Ready-made chords"; v.lines = ["Up and Down to hear the chords. Enter adds the one you are on to your loop. Control C copies it."]; I.push(choose("Starts on", "c:root", G.pick.root, noteOptions(pf)));
    I.push({ t: "zone", id: "chords", label: "Chords on " + T.sayNote(G.pick.root, pf), list: true, cur: G.pick.i, cells: T.KINDS.map(function (k) { var c = T.chord(G.pick.root, k.id); return { label: T.say(c, pf) + ". " + T.noteList(k.iv.map(function (x) { return G.pick.root + x; }), pf, c), text: T.sym(c, pf), sub: cap(k.say) }; }), wrap: 6 });
    I.push(btn("A. Add this chord to my loop", "c:add", "a", true)); I.push(btn("C. Copy this chord", "c:copy", "c")); I.push(btn("H. Hear it", "c:hear", "h")); back();
  } else if (G.page === "ready") {
    var list = readyList(G), R = readyLoop(G); v.title = "Ready-made loops"; v.lines = ["Up and Down to choose. Enter plays or stops. Control C copies the loop."];
    I.push(choose("Style", "r:group", G.lib.group, CSL.GROUPS.map(function (g) { return [g, g]; }))); I.push(choose("Key", "r:key", G.lib.key, noteOptions("key")));
    I.push({ t: "zone", id: "ready", label: G.lib.group + " loops", list: true, cur: G.lib.i, wrap: 1, cells: list.map(function (r) { var x = fromReady(r, G.lib.key), xf = fl(x); return { label: r.name + ". " + x.chords.map(function (c) { return T.say(c, xf); }).join(", "), text: r.name, sub: T.write(x.chords, x) }; }) });
    I.push(pl("this loop")); I.push(btn("N. Open it as a new loop of mine", "r:open", "n", true)); I.push(btn("A. Add its chords to the loop I have", "r:add", "a", false, "They are moved to the key of your loop")); I.push(btn("C. Copy it", "r:copy", "c")); back();
  } else if (G.page === "sound") {
    v.title = "Sound, key, speed and drums"; I.push(pl());
    I.push(choose("Key", "s:key", L.key, noteOptions("key"))); I.push(choose("Major or minor", "s:mode", L.mode, Object.keys(T.MODES).map(function (m) { return [m, cap(T.MODES[m].say)]; }))); I.push({ t: "check", label: "When I change the key, move my chords too", act: "s:movetoo", value: G.keepChords !== true });
    I.push(choose("Speed, in beats a minute", "s:tempo", L.tempo, [L.tempo].concat([40, 50, 60, 66, 72, 76, 80, 84, 88, 92, 96, 100, 104, 108, 112, 116, 120, 126, 132, 138, 144, 152, 160, 176, 200, 220, 240]).filter(function (x, i, a) { return a.indexOf(x) === i; }).sort(function (a, b) { return a - b; }).map(function (n) { return [n, String(n)]; })));
    I.push(btn("B. Tap the speed: press this a few times in time", "s:tap", "b")); I.push(choose("Instrument", "s:inst", L.inst, Y.INSTRUMENTS)); I.push(choose("How the chords are played", "s:style", L.style, Y.STYLES)); I.push(choose("Drums", "s:beat", L.beat, Y.BEATS.map(function (b) { return [b.id, b.name]; }))); I.push({ t: "check", label: "Bass", act: "s:bass", value: L.bass });
    I.push(choose("Beats in a bar", "s:meter", L.meter, [[4, "4"], [3, "3"]])); [["chords", "Chords"], ["bass", "Bass"], ["drums", "Drums"]].forEach(function (m) { I.push(choose("How loud: " + m[1].toLowerCase(), "s:mix:" + m[0], L.mix[m[0]], [0, 20, 40, 60, 80, 100, 120].concat(L.mix[m[0]]).filter(function (x, i, a) { return a.indexOf(x) === i; }).sort(function (a, b) { return a - b; }).map(function (n) { return [n, n === 0 ? "Off" : n === 80 ? "80, normal" : String(n)]; }))); });
    I.push({ t: "entry", id: "name", label: "Name of this loop", value: L.name, submit: "s:name" }); I.push(btn("Change the name", "s:name")); back();
  } else if (G.page === "type") {
    v.title = "Type or paste chords as words"; v.lines = ["Put a space between the chords. A number after a colon is how many beats. For example: C Am7 F G7:2 G/B:2", "Now in your loop: " + (T.write(L.chords, L) || "nothing yet") + "."];
    I.push({ t: "entry", id: "chords", label: "Chords", value: "", long: true, submit: "t:add" }); I.push(btn("Add these to my loop", "t:add", null, true)); I.push(btn("Put these in place of my whole loop", "t:replace")); I.push(btn("Copy my whole loop as words", "t:copy")); back();
  } else if (G.page === "mine") {
    var m = G.loops[G.mine = clamp(G.mine, 0, G.loops.length - 1)]; v.title = "My loops"; v.lines = [plural(G.loops.length, "loop") + ". Up and Down to choose. Enter opens it."];
    I.push(btn("N. A new, empty loop", "m:new", "n")); I.push({ t: "zone", id: "mine", label: "My loops", list: true, cur: G.mine, wrap: 1, cells: G.loops.map(function (l, i) { return { label: l.name + (i === G.cur ? ", open now" : "") + ". " + T.keySay(l) + ". " + (l.chords.map(function (c) { return T.say(c, fl(l)); }).join(", ") || "Empty"), text: l.name, sub: T.write(l.chords, l) || "empty", sel: i === G.cur }; }) });
    I.push(btn("Open it", "m:open", null, true)); I.push(pl("it")); I.push(btn("C. Copy its chords", "m:copy", "c")); I.push(btn("D. Make a second one like it", "m:double", "d")); I.push(btn(G.sure === G.mine ? "Yes, delete " + m.name : "Delete it", "m:delete")); back();
  } else if (G.page === "export") {
    v.title = "Save as sound or MIDI"; v.lines = ["The loop is " + plural(Math.round(Y.seconds(L)), "second") + " long. " + (G.plat.saveTo || "You choose where the file goes.")]; if (G.saved) v.lines.push(G.saved);
    I.push(choose("How many times round", "x:times", timesFor(G, L), [1, 2, 4, 8, 16].filter(function (n) { return n === 1 || n * Y.seconds(L) <= 240; }).map(function (n) { return [n, n === 1 ? "Once" : n + " times"]; }))); I.push(btn("W. Save as sound, a WAV file", "x:wav", "w", true)); I.push(btn("M. Save as MIDI, for music programs", "x:midi", "m")); back();
  } else if (G.page === "train") {
    v.title = "Train your ear"; EX.forEach(function (e, i) { var r = rec(G, e.id); I.push(btn((i + 1) + ". " + e.name + ". Level " + r.level + (r.total ? ". " + r.right + " right of " + r.total : ""), "ex:" + e.id, String(i + 1), i === 0, e.what)); }); back();
  } else if (G.page === "quiz") {
    var q = G.q, e = ex(q.ex), r = rec(G, q.ex); v.title = e.name + ", question " + q.n; v.lines = [q.done ? q.result : e.what];
    if (!q.done) { I.push(btn("H. Hear it again", "q:again", "h", true)); q.list.forEach(function (a, i) { I.push(btn((i < 9 ? i + 1 : i === 9 ? "0" : i === 10 ? "Minus" : "Equals") + ". " + answerName(q.ex, a), "q:" + i, i < 9 ? String(i + 1) : ["0", "-", "="][i - 9])); }); }
    else { I.push(btn("N. Next question", "q:next", "n", true)); I.push(btn("H. Hear " + answerName(q.ex, q.a) + " again", "q:again", "h")); if (q.given !== q.a) I.push(btn("C. Compare: hear " + answerName(q.ex, q.given), "q:mine", "c")); }
    I.push(choose("Level", "q:level", r.level, e.levels.map(function (_x, i) { return [i + 1, String(i + 1)]; }))); back("train");
  } else if (G.page === "echo") {
    var qq = G.q; v.title = "Play it back"; v.lines = [qq.result || "The loop has " + qq.want.chords.length + " chords, in " + T.keySay(qq.want) + ". Listen, and build the same loop below."];
    I.push(btn(playing && G.playing.of === "want" ? "H. Stop" : "H. Hear the loop to find", "q:again", "h")); I.push(stripItem(G, L, "What you built"));
    I.push({ t: "row", label: "Change the chord", items: [btn("Change up", "up"), btn("Change down", "down"), btn("Take away", "remove")] }); I.push(btn(playing && G.playing.of === "loop" ? "P. Stop" : "P. Play what I built", "play", "p"));
    if (qq.done) I.push(btn("N. Next loop", "q:next", "n", true)); else { I.push(btn("C. Check it", "q:check", "c", true)); I.push(btn("A. Show me the answer", "q:show", "a")); }
    I.push(choose("Level", "q:level", rec(G, "echo").level, [1, 2, 3, 4, 5].map(function (n) { return [n, String(n)]; }))); back("train");
  } else if (G.page === "settings") {
    var S = G.S; v.title = "Settings"; I.push(choose("What speaks", "set:talk", S.talk, [["auto", "Choose by itself"], ["reader", "My screen reader"], ["voice", G.plat.name === "android" ? "The phone's own voice" : "The computer's own voice"], ["off", "Nothing"]]));
    I.push(choose("How fast the voice is", "set:rate", S.rate, [[0.7, "Slow"], [1, "Normal"], [1.3, "Fast"], [1.7, "Very fast"]])); I.push(choose("How chords are called", "set:names", S.names, [["names", "By name: A minor"], ["numbers", "By number in the key: the 6"], ["both", "Both"]])); I.push(choose("How loud", "set:volume", S.volume, [20, 40, 60, 80, 100].map(function (n) { return [n, String(n)]; })));
    [["preview", "F3. Hear chords as I move"], ["duck", "F4. Make the music softer when something speaks"], ["ui", "Short sounds for copy, paste and answers"], ["large", "Large text"], ["contrast", "High contrast"]].forEach(function (x) { I.push({ t: "check", label: x[1], act: "set:" + x[0], value: S[x[0]] }); }); back();
  } else if (G.page === "help") { v.title = "Help"; CSL.HELP.forEach(function (h) { I.push({ t: "text", text: h[0] + ". " + h[1] }); }); I.push({ t: "text", text: NAME + " " + VERSION + ". Copyright (C) 2026 Carol and Josh (jhdrummer3). Free software, GNU AGPL version 3 or later. It makes all its own sounds." }); back(); }
  return v;
}
// ---- Buttons and lists
function act0(G, a, value, vals) {
  var L = loop(G), p = a.split(":"), num = parseInt(value, 10); vals = vals || {}; if (a !== "m:delete") G.sure = null;
  if (a !== "s:tap") G.taps = null;
  switch (p[0]) {
  case "page": { var was = G.page; if (G.playing && (was === "ready" || was === "mine" || was === "quiz" || was === "echo" || p[1] === "ready" || p[1] === "mine" || p[1] === "train")) stop(G); if (was === "echo") G.at = 0; if (p[1] === "chords") G.pick.root = G.pickSet ? G.pick.root : L.key; if (p[1] === "ready" && !G.libSet) G.lib.key = L.key; if (p[1] === "mine") G.mine = G.cur; G.saved = null; go(G, p[1]); if (p[1] === "loop") focus(G, "loop"); if (p[1] === "chords" || p[1] === "ready" || p[1] === "mine") focus(G, p[1]); return; }
  case "play": toggle(G); G.pv++; return;
  case "up": step(G, 1); return; case "down": step(G, -1); return;
  case "longer": case "shorter": length(G, p[0] === "longer" ? 1 : -1); return;
  case "copy": copy(G); return; case "cut": copy(G, true); return; case "paste": paste(G, value); return; case "remove": remove(G); return;
  case "undo": undo(G, "undo", "redo", "undo"); return; case "build": openBuild(G); return; case "quit": out(G, { quit: true }); return;
  case "cell": cell(G, p[1], num); return;
  case "b": build(G, p[1], value); return;
  case "c": { var c = readyChord(G); if (p[1] === "root") { G.pick.root = num; G.pickSet = true; G.pv++; hear(G, readyChord(G), L, true); } else if (p[1] === "hear") hear(G, c, L, true); else if (p[1] === "copy") copyList(G, [c], L, T.say(c, fl(L))); else if (insert(G, [c], Math.min(L.chords.length, G.at + 1), "paste")) tell(G, "Added " + T.say(c, fl(L)) + ". It is number " + (G.at + 1) + " in your loop."); return; }
  case "r": { if (p[1] === "group") { stopReady(G); G.lib.group = value; G.lib.i = 0; G.pv++; return; } if (p[1] === "key") { G.lib.key = num; G.libSet = true; G.pv++; if (G.playing) play(G, readyLoop(G), "ready", true); return; } var R = readyLoop(G); if (p[1] === "open") addLoop(G, R, R.name); else if (p[1] === "copy") copyList(G, R.chords, R, R.name); else { stop(G); var by = T.mod(L.key - R.key + 6, 12) - 6, l2 = R.chords.map(function (c) { return T.move(c, by); }), place = L.chords.length ? Math.min(L.chords.length, G.at + 1) : 0; if (insert(G, l2, place, "paste")) { go(G, "loop"); focus(G, "loop"); tell(G, "Added the " + plural(l2.length, "chord") + " of " + R.name + ", in " + T.keySay(L) + "."); } } return; }
  case "s": sound(G, L, p, value, vals); return;
  case "t": { if (p[1] === "copy") { if (!L.chords.length) { tell(G, "Your loop is empty."); return; } copyList(G, L.chords, L, "your loop as words"); return; } var rd = T.read(vals.chords || "", L.meter === 3 ? 3 : 4); if (!rd.chords.length) { blip(G, "edge"); tell(G, (vals.chords || "").trim() ? "I could not read any chords in that. Chords look like this: C Am F G7." : "Type some chords first, such as C Am F G."); return; } if (p[1] === "replace") { mark(G); L.chords = fit(rd.chords); G.at = 0; changed(G); blip(G, "paste"); } else if (!insert(G, rd.chords, L.chords.length ? Math.min(L.chords.length, G.at + 1) : 0, "paste")) return; go(G, "loop"); focus(G, "loop"); tell(G, (p[1] === "replace" ? "Your loop now has " : "Added ") + plural(rd.chords.length, "chord") + "." + (rd.bad.length ? " I could not read: " + rd.bad.slice(0, 5).join(", ") + "." : "")); return; }
  case "m": { var i = G.mine, M = G.loops[i]; if (p[1] === "open") openLoop(G, i); else if (p[1] === "new") { stop(G); addLoop(G, blank("Loop " + (G.loops.length + 1))); } else if (p[1] === "copy") { if (M.chords.length) copyList(G, M.chords, M, M.name); else tell(G, "This loop is empty."); } else if (p[1] === "double") { stop(G); addLoop(G, clone(M), M.name); }
    else if (p[1] === "delete") { if (G.sure !== i) { G.sure = i; G.pv++; tell(G, "Press the button again to delete " + M.name + "."); return; } G.sure = null; stop(G); G.loops.splice(i, 1); G.redo = []; G.undo = [{ cur: i, L: M, at: 0, gone: true }]; if (!G.loops.length) G.loops.push(blank("Loop 1")); G.cur = clamp(G.cur > i ? G.cur - 1 : G.cur, 0, G.loops.length - 1); G.at = 0; save(G); G.pv++; focus(G, "mine"); blip(G, "gone"); tell(G, "Deleted " + M.name + ". Control Z brings it back."); } return; }
  case "x": { if (p[1] === "times") { G.times = num; G.pv++; return; } if (!L.chords.length) { tell(G, "Your loop is empty. Add some chords first."); return; } var n = timesFor(G, L); if (G.playing) stop(G); tell(G, "Saving."); out(G, { save: p[1], loop: clone(L), times: n, name: (L.name.replace(/[^\w \-]/g, "").trim() || "Loop") + (p[1] === "wav" ? ".wav" : ".mid") }); return; }
  case "saved": G.saved = value; G.pv++; tell(G, value, true); return;
  case "ex": newQuestion(G, p[1]); return;
  case "q": { if (!G.q) return; if (p[1] === "next") newQuestion(G, G.q.ex); else if (p[1] === "again") { if (G.playing && (G.playing.of === "want" || G.playing.of === "question")) stop(G); else ask(G); if (G.q.ex === "echo") G.pv++; } else if (p[1] === "mine") ask(G, G.q.given); else if (p[1] === "level") { var rr = rec(G, G.q.ex); rr.level = clamp(num, 1, 5); rr.last = []; save(G); G.q.n = 0; newQuestion(G, G.q.ex); } else if (p[1] === "check") check(G); else if (p[1] === "show") { G.q.shown = true; if (G.playing) stop(G); G.q.mine.chords = clone(G.q.want.chords); G.at = 0; if (!G.q.done) score(G, false); G.q.done = true; G.q.result = "The answer: " + G.q.want.chords.map(function (c) { return "the " + T.degree(c, G.q.want); }).join(", ") + ". " + G.q.want.chords.map(function (c) { return T.say(c, fl(G.q.want)); }).join(", ") + "."; G.pv++; tell(G, G.q.result, true); } else answer(G, parseInt(p[1], 10)); return; }
  case "set": { var k = p[1]; if (!(k in DEFAULTS)) return; G.S[k] = typeof DEFAULTS[k] === "number" ? parseFloat(value) : typeof DEFAULTS[k] === "boolean" ? !!value : value; save(G); G.pv++; if (k === "volume") out(G, { volume: true }); return; }
  }
}
// A sound file is at most four minutes.
function timesFor(G, L) { var n = G.times || 4; while (n > 1 && n * Y.seconds(L) > 240) n /= 2; return n; }
function stopReady(G) { if (G.playing) stop(G); }
function length(G, by) { var L = loop(G), c = L.chords[G.at]; if (!c) { blip(G, "edge"); return; } var n = c.beats + by; if (n < 1 || n > 16 || Y.lengthBeats(L) + by > MAXBEATS) { blip(G, "edge"); return; } edit(G, function (c) { c.beats = n; }, true); }
function build(G, what, value) {
  var D = G.draft, c = D.c, L = G.loops[G.cur], num = parseInt(value, 10);
  if (what === "keep" || what === "add") { if (c.notes && !c.notes.length) { tell(G, "This chord has no notes."); return; } if (what === "keep" && L.chords[D.at]) { mark(G); if (Y.lengthBeats(L) - L.chords[D.at].beats + c.beats > MAXBEATS) { blip(G, "edge"); tell(G, "That is too long. A loop has at most " + MAXBEATS + " beats."); return; } L.chords[D.at] = clone(c); G.at = D.at; changed(G); blip(G, "paste"); } else if (!insert(G, [c], L.chords.length ? Math.min(L.chords.length, G.at + 1) : 0, "paste")) return; go(G, "loop"); focus(G, "loop"); tell(G, (what === "keep" ? "Kept " : "Added ") + T.say(c, fl(L)) + "."); return; }
  if (what === "copy") { if (!c.notes || c.notes.length) copyList(G, [c], L, T.say(c, fl(L))); return; }
  if (what === "root") { if (c.notes && c.kind) { c.notes = null; } if (c.notes) { var by = T.mod(num - c.root + 6, 12) - 6; D.c = T.move(c, by); D.c.root = num; } else { if (c.bass !== null) c.bass = null; c.root = num; } }
  else if (what === "kind") { if (value === "own" || !T.KIND[value]) return; c.kind = value; c.notes = null; c.inv = Math.min(c.inv, T.KIND[value].iv.length - 1); }
  else if (what === "inv") c.inv = num; else if (what === "bass") c.bass = value === "same" || num === c.root ? null : num; else if (what === "beats") c.beats = clamp(num, 1, 16);
  if (what !== "hear") G.pv++; c = D.c; var ns = draftNotes(G); if (ns.length && what !== "beats") out(G, { notes: [[0, what === "bass" || c.bass !== null ? [T.bassOf(c)].concat(ns) : ns, 1.6, 0.9]], inst: L.inst });
}
function sound(G, L, p, value, vals) {
  var num = parseInt(value, 10);
  if (p[1] === "movetoo") { G.keepChords = !value; G.pv++; return; }
  if (p[1] === "tap") { var now = Date.now(), t = G.taps && now - G.taps[G.taps.length - 1] < 2500 ? G.taps : []; t.push(now); if (t.length > 8) t.shift(); G.taps = t; if (t.length < 3) return; var bpm = clamp(Math.round(60000 * (t.length - 1) / (t[t.length - 1] - t[0])), 40, 240); if (bpm === L.tempo) return; if (t.length === 3) mark(G); L.tempo = bpm; changed(G); out(G, { status: "Speed " + bpm }); return; }
  if (p[1] === "name") { var n = String(vals.name || "").trim().slice(0, 40); if (!n || n === L.name) return; mark(G); L.name = n; save(G); G.pv++; tell(G, "The loop is now called " + n + "."); return; }
  mark(G);
  if (p[1] === "key") { var by = T.mod(num - L.key + 6, 12) - 6; L.key = num; if (!G.keepChords) L.chords = L.chords.map(function (c) { return T.move(c, by); }); } else if (p[1] === "mix") L.mix[p[2]] = num; else if (p[1] === "bass") L.bass = !!value; else if (p[1] === "tempo" || p[1] === "meter") L[p[1]] = num; else L[p[1]] = value;
  if (p[1] === "beat" && Y.beatOf(value).steps === 12) L.meter = 3;
  G.loops[G.cur] = tidyLoop(L, G.cur); changed(G);
}
function tempo(G, by) { var L = G.loops[G.cur], n = clamp(L.tempo + by, 40, 240); if (n === L.tempo) { blip(G, "edge"); return; } mark(G); L.tempo = n; changed(G); tell(G, "Speed " + n + "."); }
// A chord, piano key or line was clicked or touched.
function cell(G, zone, i) {
  if (zone === "loop") { if (i >= loop(G).chords.length) { G.at = loop(G).chords.length; G.from = null; focus(G, "loop"); G.pv++; tell(G, "Choose a chord to add: ready-made chords, or build one."); return; } if (G.from !== null) { G.from = null; G.pv++; } G.at = i; focus(G, "loop"); hear(G, loop(G).chords[i], null, true); }
  else if (zone === "keys") { G.draft.k = i; toggleKey(G); }
  else if (zone === "chords") { G.pick.i = i; focus(G, zone); hear(G, readyChord(G), loop(G), true); }
  else if (zone === "ready") { var same = G.lib.i === i; G.lib.i = i; focus(G, zone); if (G.playing) { stop(G); if (!same) play(G, readyLoop(G), "ready"); } else play(G, readyLoop(G), "ready"); G.pv++; }
  else if (zone === "mine") { G.mine = i; focus(G, zone); G.sure = null; if (G.playing) stop(G); if (G.loops[i].chords.length) play(G, G.loops[i], "mine"); G.pv++; }
}
// ---- Keys. zone: which row or list the person is in, or null. Gives back null when the key does nothing here.
function zoneKey(G, zone, k) {
  var L = loop(G), n, i;
  if (zone === "loop") {
    n = L.chords.length;
    switch (k) {
    case "left": moveTo(G, G.at - 1); return true; case "right": moveTo(G, G.at + 1); return true; case "home": moveTo(G, 0); return true; case "end": moveTo(G, n); return true;
    case "up": step(G, 1); return true; case "down": step(G, -1); return true;
    case "shift+left": moveTo(G, G.at - 1, true); return true; case "shift+right": moveTo(G, G.at + 1, true); return true;
    case "shift+up": case "shift+down": edit(G, function (c) { var d = T.move(c, k === "shift+up" ? 1 : -1); for (var x in d) c[x] = d[x]; }); return true;
    case "ctrl+left": shift(G, -1); return true; case "ctrl+right": shift(G, 1); return true; case "ctrl+a": if (!n) return true; G.from = 0; G.at = n - 1; G.pv++; focus(G, "loop"); tell(G, "The whole loop is chosen, " + plural(n, "chord") + "."); return true;
    case "ctrl+d": { var r = range(G); if (r[0] >= n) { blip(G, "edge"); return true; } var part = clone(L.chords.slice(r[0], r[1])); if (insert(G, part, r[1], "paste")) { focus(G, "loop"); tell(G, "Doubled " + plural(part.length, "chord") + "."); } return true; }
    case "delete": case "backspace": remove(G); return true; case "space": toggle(G); G.pv++; focus(G, "loop"); return true;
    case "enter": if (L.chords[G.at]) hear(G, L.chords[G.at], null, true); else if (G.page === "loop") openBuild(G); return true;
    case "k": edit(G, function (c) { var j = T.KINDS.map(function (x) { return x.id; }).indexOf(c.kind); c.kind = T.KINDS[(j + 1) % T.KINDS.length].id; c.notes = null; }); return true;
    case "shift+k": edit(G, function (c) { var j = T.KINDS.map(function (x) { return x.id; }).indexOf(c.kind); c.kind = T.KINDS[(Math.max(0, j) - 1 + T.KINDS.length) % T.KINDS.length].id; c.notes = null; }); return true;
    case "m": edit(G, function (c) { var pair = { maj: "min", min: "maj", "7": "m7", m7: "7", maj7: "m7", "6": "m6", m6: "6", "9": "m9", m9: "9", maj9: "m9", add9: "madd9", madd9: "add9" }; c.kind = pair[c.kind] || "min"; c.notes = null; }); return true;
    case "i": edit(G, function (c, L) { if (c.notes) { var a = c.notes.slice(); a.push(a.shift() + 12); if (a[a.length - 1] > 95) a = a.map(function (x) { return x - 12; }); c.notes = a.sort(function (x, y) { return x - y; }); return; } c.inv = c.inv + 1 >= T.KIND[c.kind].iv.length ? 0 : c.inv + 1; }); if (L.chords[G.at]) { var v = T.voicing(L.chords[G.at]); tell(G, cap(T.spell(L.chords[G.at], T.mod(v[0], 12), fl(L))) + " at the bottom."); } return true;
    case "l": length(G, 1); return true; case "shift+l": length(G, -1); return true;
    }
    if (/^[1-8]$/.test(k)) { addDegree(G, parseInt(k, 10)); return true; }
    if (/^shift\+[1-7]$/.test(k)) { addDegree(G, parseInt(k.slice(6), 10), true); return true; }
    return false;
  }
  if (zone === "keys") {
    var D = G.draft, to = { left: D.k - 1, right: D.k + 1, up: D.k + 12, down: D.k - 12, home: 0, end: KEYS - 1 }[k];
    if (to !== undefined) { focus(G, "keys"); if (to < 0 || to >= KEYS) { blip(G, "edge"); return true; } D.k = to; if (!G.playing) out(G, { notes: [[0, [LOW + to], 0.7, 0.8]], inst: L.inst }); return true; }
    if (k === "enter" || k === "space") { toggleKey(G); return true; } return false;
  }
  var get = { chords: [G.pick, T.KINDS.length], ready: [G.lib, readyList(G).length], mine: [{ i: G.mine }, G.loops.length] }[zone]; if (!get) return false;
  i = get[0].i; var t = { up: i - 1, left: i - 1, down: i + 1, right: i + 1, home: 0, end: get[1] - 1, pageup: Math.max(0, i - 8), pagedown: Math.min(get[1] - 1, i + 8) }[k];
  if (t !== undefined) { focus(G, zone); if (t < 0 || t >= get[1]) { blip(G, "edge"); return true; } if (zone === "mine") { G.mine = t; if (G.sure !== null && G.sure !== undefined) { G.sure = null; G.pv++; } } else get[0].i = t; if (zone === "chords") hear(G, readyChord(G)); else if (G.playing) { stop(G); G.pv++; } return true; }
  if (k === "enter") { if (zone === "chords") act0(G, "c:add"); else if (zone === "ready") { toggle(G); G.pv++; } else act0(G, "m:open"); focus(G, zone === "mine" ? "loop" : zone); return true; }
  if (k === "space") { if (zone === "chords") hear(G, readyChord(G), L, true); else { toggle(G); G.pv++; } focus(G, zone); return true; }
  if (k === "ctrl+c") { act0(G, zone[0] + ":copy"); return true; }
  if (k === "delete" && zone === "mine") { act0(G, "m:delete"); return true; }
  return false;
}
function key0(G, k, zone, extra) {
  var v = view(G), S = G.S; if (zone && !v.items.some(function (i) { return i.t === "zone" && i.id === zone; })) zone = null;
  if (k !== "delete" && k !== "enter" && k !== "space" && G.sure !== null && G.sure !== undefined && k !== "tab") { G.sure = null; G.pv++; }
  if (zone && zoneKey(G, zone, k)) return true;
  if (k === "escape") { if (v.back) act0(G, v.back); else if (G.from !== null) { G.from = null; G.pv++; focus(G, "loop"); tell(G, "Nothing chosen."); } else if (G.playing) { stop(G); G.pv++; } else return false; return true; }
  if (k === "f1") { act0(G, "page:help"); return true; }
  if (k === "f2") { var o = ["auto", "reader", "voice", "off"]; S.talk = o[(o.indexOf(S.talk) + 1) % 4]; save(G); G.pv++; out(G, { say: { auto: "What speaks: chosen by itself.", reader: "Your screen reader speaks.", voice: "The computer's own voice speaks.", off: "Nothing speaks." }[S.talk], force: true }); return true; }
  if (k === "f3" || k === "f4") { var w = k === "f3" ? "preview" : "duck"; S[w] = !S[w]; save(G); G.pv++; tell(G, (w === "preview" ? "Hear chords as you move: " : "Softer music when something speaks: ") + (S[w] ? "on." : "off.")); return true; }
  if (k === "ctrl+z") { undo(G, "undo", "redo", "undo"); return true; } if (k === "ctrl+y" || k === "ctrl+shift+z") { undo(G, "redo", "undo", "do again"); return true; }
  if (G.page === "loop" || G.page === "echo") { if (k === "ctrl+c") { copy(G); return true; } if (k === "ctrl+x") { copy(G, true); return true; } }
  if (k === "ctrl+c" && G.page === "build") { act0(G, "b:copy"); return true; } if (k === "ctrl+c" && (G.page === "chords" || G.page === "ready" || G.page === "mine")) { act0(G, G.page[0] + ":copy"); return true; }
  if (k === "ctrl+v" || k === "ctrl+shift+v") { if (G.page === "quiz") return false; paste(G, extra, k === "ctrl+shift+v"); return true; }
  // The letter or number that a button says first.
  for (var i = 0; i < v.items.length; i++) if (v.items[i].key === k) { act0(G, v.items[i].act); return true; }
  if (k === "p") { toggle(G); G.pv++; return true; }
  if (k === "w") { var P = G.playing; if (!P) { tell(G, "The loop is not playing."); return true; } var j = slotAt(P.L, G.plat.position ? G.plat.position() : 0); if (P.of === "question" || P.of === "want") tell(G, "Chord " + (j + 1) + "."); else if (P.L.chords[j]) tell(G, chordSay(G, P.L.chords[j], P.L) + ", " + (j + 1) + " of " + P.L.chords.length + "."); return true; }
  if ((k === "-" || k === "=" || k === "+") && (G.page === "loop" || G.page === "sound")) { tempo(G, k === "-" ? -2 : 2); return true; }
  if (/^[1-8]$/.test(k) && (G.page === "loop" || G.page === "echo")) { addDegree(G, parseInt(k, 10)); return true; }
  return false;
}
// Which chord sounds at this moment.
function slotAt(L, sec) { var b = (sec * L.tempo / 60) % Math.max(1, Y.lengthBeats(L)), i = 0; for (; i < L.chords.length; i++) { b -= L.chords[i].beats; if (b < 0) return i; } return 0; }
function run(G, f) { G.ev = []; var r = f(), ev = G.ev; G.ev = []; return r === false ? null : ev; }
function start(G) { return run(G, function () { focus(G, "loop"); if (G.first) tell(G, "Welcome to Chord Snap. This is your first loop, with four chords. Space plays it. Left and Right go along the chords, and Up and Down change them. F1 is help."); }); }
function act(G, a, value, vals) { return run(G, function () { act0(G, a, value, vals); }) || []; }
function key(G, k, zone, extra) { return run(G, function () { return key0(G, k, zone, extra); }); }
// The window asks which row or list must be focused, once.
function takeFocus(G) { var f = G.focus; G.focus = null; return f; }
function zoneCur(G, id) { var z = view(G).items.filter(function (i) { return i.t === "zone" && i.id === id; })[0]; return z ? z.cur : 0; }
// Tab or a screen reader went to another chord by itself: follow it.
function landed(G, zone, i) { if (zone === "loop") { if (i !== G.at && G.from === null) G.at = i; } else if (zone === "keys") G.draft.k = i; else if (zone === "chords") G.pick.i = i; else if (zone === "ready") G.lib.i = i; else if (zone === "mine") G.mine = i; }
return { VERSION: VERSION, NAME: NAME, EX: EX, newApp: newApp, start: start, view: view, act: act, key: key, slotAt: slotAt, takeFocus: takeFocus, zoneCur: zoneCur, landed: landed, loop: loop, fromReady: fromReady };
})();
if (typeof module !== "undefined") module.exports = CS;
