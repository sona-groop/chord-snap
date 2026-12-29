// SPDX-License-Identifier: AGPL-3.0-or-later
// Chord Snap for Windows, Android and a web browser. The app itself (snap.js) and its sounds (synth.js) are
// shared with Linux; this file shows the pages, plays, speaks, copies, pastes and saves.
// Copyright (C) 2026 Carol and Josh (jhdrummer3).
"use strict";
const $ = id => document.getElementById(id), KEY = "chord-snap";
// ---- The host: Windows (Electron), Android, or nothing (a web page)
const host = (() => {
  if (window.AppHost) return window.AppHost;
  const n = window.AppNative;
  if (n && n.request) {
    const waiting = {}; let next = 1;
    window.appReply = (id, ok, data) => { const w = waiting[id]; if (!w) return; delete waiting[id]; let v = data; try { v = JSON.parse(data); } catch (e) { /* text */ } ok ? w.res(v) : w.rej(new Error(String(v))); };
    return { platform: "android", call: (m, a) => new Promise((res, rej) => { const id = next++; waiting[id] = { res, rej }; n.request(id, m, JSON.stringify(a || {})); }), screenReader: () => !!(n.isScreenReaderOn && n.isScreenReaderOn()) };
  }
  return { platform: "web", screenReader: () => true, call: () => Promise.reject(new Error("not here")) };
})();
const WINDOWS = host.platform === "windows", ANDROID = host.platform === "android", TEST = !!host.test;
let stored = null; try { stored = JSON.parse(localStorage.getItem(KEY)); } catch (e) { stored = null; }
const player = { cur: null, wait: 0, note: null };
const plat = { name: host.platform, canQuit: WINDOWS, position: () => position(), saveTo: WINDOWS ? "The file goes in your Music folder, in the folder Chord Snap." : ANDROID ? "The phone asks where to put the file." : "The browser puts the file with your downloads." };
const G = CS.newApp(stored, plat);
function persist() { G.dirty = false; try { localStorage.setItem(KEY, JSON.stringify(G.store)); } catch (e) { console.log("not saved: " + e); } }

// ---- Sound
let ac = null; const uiBuf = {};
function audio() { if (!ac) { const A = window.AudioContext || window.webkitAudioContext; try { ac = new A({ sampleRate: CSY.RATE }); } catch (e) { try { ac = new A(); } catch (e2) { return null; } } } if (ac.state === "suspended") ac.resume(); return ac; }
function buffer(b) { const x = ac.createBuffer(2, b.l.length, CSY.RATE); x.copyToChannel(b.l, 0); x.copyToChannel(b.r, 1); return x; }
function source(b, vol) { const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = b; g.gain.value = vol; s.connect(g).connect(ac.destination); s.gainNode = g; return s; }
function fade(s, secs) { if (!s) return; try { s.gainNode.gain.setTargetAtTime(0, ac.currentTime, secs / 3); s.stop(ac.currentTime + secs * 2); } catch (e) { /* it is over */ } }
const vol = () => G.S.volume / 80;
function playNotes(e) { if (!audio()) return; fade(player.note, 0.05); player.note = source(buffer(CSY.notes(e.notes, e.inst)), vol()); player.note.start(); }
function playUi(name) { if (!audio()) return; if (!uiBuf[name]) uiBuf[name] = buffer(CSY.ui(name)); source(uiBuf[name], vol() * 0.7).start(); }
function position() { const c = player.cur; return c ? (ac.currentTime - c.t0 + c.offset) % c.secs : 0; }
// A loop goes round without a gap. When you change it while it plays, the new one goes on at the same beat.
function playLoop(L, keep) {
  clearTimeout(player.wait);
  if (keep && player.cur) { player.wait = setTimeout(() => startLoop(L, true), 70); return; }
  startLoop(L, false);
}
function startLoop(L, keep) {
  if (!audio()) return; const buf = buffer(CSY.render(L)), old = keep ? player.cur : null, secs = buf.duration;
  if (!keep) stopLoop(); fade(player.note, 0.05); player.note = null;
  const s = source(buf, vol()), at = ac.currentTime + 0.02, offset = old ? ((at - old.t0 + old.offset) % old.secs * old.tempo / L.tempo) % secs : 0;
  s.loop = true; s.start(at, offset); if (old) fade(old.s, 0.03); player.cur = { s, t0: at, offset, secs, tempo: L.tempo };
}
function stopLoop() { clearTimeout(player.wait); if (player.cur) fade(player.cur.s, 0.06); player.cur = null; }
let duckTimer = 0;
function duck(text) { if (!G.S.duck || !player.cur || mode() === "off") return; const g = player.cur.s.gainNode.gain; g.setTargetAtTime(vol() * 0.3, ac.currentTime, 0.05); clearTimeout(duckTimer); duckTimer = setTimeout(() => { if (player.cur) player.cur.s.gainNode.gain.setTargetAtTime(vol(), ac.currentTime, 0.15); }, Math.min(6000, 600 + text.split(/\s+/).length * 330)); }

// ---- Speaking: your screen reader (it reads the line at the bottom), or the computer's own voice
const mode = () => G.S.talk === "auto" ? (host.screenReader() ? "reader" : "voice") : G.S.talk;
let odd = false;
function status(text) { odd = !odd; $("status").setAttribute("aria-live", mode() === "reader" ? "polite" : "off"); $("status").textContent = text + (odd ? "" : "\u00a0"); }
function speak(text, urgent) {
  if (ANDROID && window.AppNative.speak) window.AppNative.speak(text, G.S.rate, !!urgent);
  else if (window.speechSynthesis && !TEST) { if (urgent) speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.rate = G.S.rate; u.lang = "en-US"; speechSynthesis.speak(u); }
}
function say(text, urgent, force) { status(text); duck(text); if (mode() === "voice" || (force && mode() === "off")) speak(text, urgent); }

// ---- What the app asks for
let said = false;
function run(evs, fromRow) {
  said = false;
  for (const e of evs || []) {
    if (e.say) { say(e.say, e.urgent || !said, e.force); said = true; }
    if (e.status) status(e.status);
    if (e.ui) playUi(e.ui);
    if (e.stop || e.notes || e.play) clearTimeout(player.late);
    if (e.stop) stopLoop();
    if (e.late && mode() !== "off") { player.late = setTimeout(() => e.notes ? playNotes(e) : playLoop(e.play), 1900 / G.S.rate); continue; }
    if (e.notes) playNotes(e);
    if (e.play) playLoop(e.play, e.keep);
    if (e.volume && player.cur) player.cur.s.gainNode.gain.value = vol();
    if (e.clip) (WINDOWS || ANDROID ? host.call("clipWrite", { text: e.clip }) : navigator.clipboard ? navigator.clipboard.writeText(e.clip) : Promise.reject()).catch(() => {});
    if (e.save) setTimeout(() => saveFile(e), 60);
    if (e.quit) { persist(); host.call("quit", {}).catch(() => {}); }
  }
  if (G.dirty) persist();
  document.body.classList.toggle("contrast", !!G.S.contrast); document.body.classList.toggle("big", !!G.S.large);
  const zone = CS.takeFocus(G); if (G.pv !== shownPv) render();
  // From a button below the row, the focus stays there, and the chord is said.
  if (zone && fromRow) { const c = cells(zone)[CS.zoneCur(G, zone)]; if (c && !said) say(c.getAttribute("aria-label"), true); roll(zone); } else if (zone) focusCell(zone);
}
function act(a, value, fromRow) {
  audio();
  if (a === "paste") { clipText().then(t => run(CS.act(G, "paste", t), fromRow)); return; }
  run(CS.act(G, a, value, values()), fromRow);
}
const clipText = () => (WINDOWS || ANDROID ? host.call("clipRead", {}) : navigator.clipboard && navigator.clipboard.readText ? navigator.clipboard.readText() : Promise.resolve("")).then(t => String(t || "").slice(0, 5000), () => "");
function values() { const v = {}; document.querySelectorAll("[data-entry]").forEach(e => { v[e.dataset.entry] = e.value; }); return v; }
async function saveFile(e) {
  let answer;
  try {
    const bytes = e.save === "wav" ? CSY.wav24(CSY.render(e.loop, e.times, true)) : CSY.midi(e.loop, e.times);
    if (WINDOWS) answer = "Saved as " + await host.call("save", { name: e.name, bytes }) + ".";
    else if (ANDROID) {
      await host.call("saveStart", {}); for (let i = 0; i < bytes.length; i += 393216) { let s = ""; const part = bytes.subarray(i, i + 393216); for (let j = 0; j < part.length; j += 8192) s += String.fromCharCode.apply(null, part.subarray(j, j + 8192)); await host.call("saveChunk", { data: btoa(s) }); }
      answer = await host.call("saveEnd", { name: e.name, type: e.save === "wav" ? "audio/x-wav" : "audio/midi" }) === "yes" ? "Saved as " + e.name + "." : "Not saved.";
    } else { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([bytes], { type: e.save === "wav" ? "audio/wav" : "audio/midi" })); a.download = e.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); answer = "Saved as " + e.name + ", with your downloads."; }
  } catch (err) { console.log("save: " + err); answer = "Sorry, the file could not be saved."; }
  run(CS.act(G, "saved", answer));
}

// ---- The page. When only something on it changed, only that is changed, so a screen reader stays where it is.
let shownPv = 0, shownId = "", shape = "", nodes = [];
function el(tag, props, kids) { const e = document.createElement(tag); for (const k in props || {}) { if (k === "text") e.textContent = props[k]; else if (k === "cls") e.className = props[k]; else if (props[k] !== null && props[k] !== undefined) e.setAttribute(k, props[k]); } for (const c of kids || []) e.appendChild(c); return e; }
const cells = zone => { const z = document.querySelector('[data-zone="' + zone + '"]'); return z ? [...z.children] : []; };
function roll(zone) { const list = cells(zone), cur = CS.zoneCur(G, zone); list.forEach((c, i) => { c.tabIndex = i === cur ? 0 : -1; }); return list[cur]; }
function focusCell(zone) { const c = roll(zone); if (c) { c.focus(); c.scrollIntoView({ block: "nearest" }); } }
function fillCell(b, c) { b.setAttribute("aria-label", c.label); b.className = "cell" + (c.sel ? " sel" : "") + (c.black ? " black" : ""); b.textContent = ""; b.appendChild(el("b", { text: c.text, "aria-hidden": "true" })); if (c.sub) b.appendChild(el("span", { text: c.sub, "aria-hidden": "true" })); }
function newCell(z, i) { const b = el("button", { type: "button" }); b.addEventListener("click", () => act("cell:" + z, i())); return b; }
function fillZone(z, it) {
  const cur = CS.zoneCur(G, it.id);
  while (z.children.length > it.cells.length) z.lastChild.remove();
  while (z.children.length < it.cells.length) { const b = newCell(it.id, () => [...z.children].indexOf(b)); z.appendChild(b); }
  it.cells.forEach((c, i) => {
    let b = z.children[i]; if (b.getAttribute("aria-label") === c.label && b.classList.contains("sel") === !!c.sel) return;
    // The chord you are on gets a new button, so that every screen reader says its new name.
    if (i === cur && b === document.activeElement) { const n = newCell(it.id, () => [...z.children].indexOf(n)); z.insertBefore(n, b); fillCell(n, c); n.tabIndex = 0; if (!said || mode() === "reader") n.focus(); else { quiet = true; n.focus(); quiet = false; } b.remove(); b = n; } else fillCell(b, c);
  });
  roll(it.id);
}
let quiet = false, filling = false;
function fill(n, it) { filling = true; try { fillIt(n, it); } finally { filling = false; } }
function fillIt(n, it) {
  if (it.t === "button") { n.textContent = it.label; n.className = "item" + (it.main ? " main" : ""); if (it.key && it.key.length === 1) n.setAttribute("aria-keyshortcuts", it.key.toUpperCase()); if (it.desc) n.setAttribute("aria-description", it.desc); }
  else if (it.t === "text") n.textContent = it.text;
  else if (it.t === "check") n.querySelector("input").checked = !!it.value;
  else if (it.t === "choose") { const s = n.querySelector("select"), want = JSON.stringify(it.options); if (s.dataset.o !== want) { s.dataset.o = want; s.textContent = ""; it.options.forEach(o => s.appendChild(el("option", { value: String(o[0]), text: o[1] }))); } s.value = String(it.value); }
  else if (it.t === "zone") { n.setAttribute("aria-label", it.label); fillZone(n, it); }
}
function make(it, i) {
  let n;
  if (it.t === "button") { n = el("button", { type: "button", "data-act": it.act }); n.addEventListener("click", () => act(CS.view(G).items[i].act)); }
  else if (it.t === "text") n = el("p", { tabindex: "0" });
  else if (it.t === "check") { const c = el("input", { type: "checkbox", id: "i" + i }); c.addEventListener("change", () => act(it.act, c.checked)); n = el("div", { cls: "check" }, [c, el("label", { for: "i" + i, text: it.label })]); }
  else if (it.t === "choose") { const s = el("select", { id: "i" + i }); s.addEventListener("change", () => act(it.act, s.value)); n = el("div", { cls: "entry" }, [el("label", { for: "i" + i, text: it.label }), s]); }
  else if (it.t === "entry") { const e = el("input", { id: "i" + i, type: "text", autocomplete: "off", autocapitalize: "off", spellcheck: "false", maxlength: it.long ? "2000" : "40", "data-entry": it.id }); e.value = it.value || ""; e.addEventListener("keydown", ev => { if (ev.key === "Enter") { ev.preventDefault(); act(it.submit); } }); n = el("div", { cls: "entry" }, [el("label", { for: "i" + i, text: it.label }), e]); }
  else if (it.t === "zone") n = el("div", { role: "application", "data-zone": it.id, cls: "zone w" + it.wrap });
  else if (it.t === "row") { n = el("div", { role: "toolbar", "aria-label": it.label, cls: "row" }); it.items.forEach((b, k) => { const x = el("button", { type: "button", text: b.label, tabindex: k ? "-1" : "0", "data-act": b.act }); x.addEventListener("click", () => { [...n.children].forEach(o => { o.tabIndex = o === x ? 0 : -1; }); act(b.act, undefined, true); }); n.appendChild(x); }); }
  fill(n, it); return n;
}
const shapeOf = v => v.id + "|" + v.lines.length + "|" + v.items.map(i => i.t + ":" + (i.t === "button" || i.t === "zone" || i.t === "entry" ? "" : i.act || i.label || "")).join(",") + (v.id === "quiz" ? G.q.n + "" + G.q.done : "");
function render() {
  const v = CS.view(G), m = $("main"), sh = shapeOf(v), same = v.id === shownId; shownPv = G.pv; const fresh = !same && shownId; document.title = v.title + " - " + CS.NAME;
  if (sh === shape) { m.querySelector("h1").textContent = v.title; m.firstChild.setAttribute("aria-label", v.title); const ps = m.querySelectorAll(".line"); v.lines.forEach((t, i) => { if (ps[i].textContent !== t) ps[i].textContent = t; }); v.items.forEach((it, i) => fill(nodes[i], it)); return; }
  const had = same && document.activeElement ? nodes.findIndex(n => n.contains(document.activeElement)) : -1; shape = sh; shownId = v.id; m.textContent = "";
  // The page has a name, so a screen reader says it when you come in.
  const page = el("div", { role: "group", "aria-label": v.title }); m.appendChild(page); if (fresh && !said && mode() === "voice") { speak(v.title, true); said = true; }
  const h = el("h1", { text: v.title, tabindex: "-1" }); page.appendChild(h); v.lines.forEach(t => page.appendChild(el("p", { cls: "line", text: t })));
  nodes = v.items.map((it, i) => make(it, i)); nodes.forEach(n => page.appendChild(n)); window.scrollTo(0, 0);
  const zone = v.items.find(i => i.t === "zone"), pick = n => n.matches("button,p") ? n : n.querySelector('[tabindex="0"],select,input,button');
  let to = v.id === "quiz" ? nodes[v.items.findIndex(i => i.main)] : had >= 0 && nodes[had] ? pick(nodes[had]) : v.id === "type" ? m.querySelector("input") : zone && zone.list ? null : m.querySelector("button,select") || h;
  if (!to && zone) to = roll(zone.id); (to || h).focus();
}
document.addEventListener("focusin", ev => {
  const t = ev.target, z = t.parentNode && t.parentNode.dataset ? t.parentNode.dataset.zone : null; if (z && !filling) { CS.landed(G, z, [...t.parentNode.children].indexOf(t)); roll(z); }
  if (quiet) return; let text = t.getAttribute("aria-label") || (t.labels && t.labels[0] ? t.labels[0].textContent : t.textContent) || "";
  if (t.type === "checkbox") text += t.checked ? ", on" : ", off"; else if (t.tagName === "SELECT") text += ", " + (t.selectedOptions[0] || {}).text; else if (t.tagName === "INPUT") text += ", " + (t.value || "empty");
  if (player.cur) duck(text); if (mode() === "voice" && text) speak(text, !said);
});
// The chord that sounds now is marked in the picture.
setInterval(() => { document.querySelectorAll(".now").forEach(c => c.classList.remove("now")); if (!player.cur || !G.playing || G.playing.of !== "loop") return; const c = cells("loop")[CS.slotAt(G.playing.L, position())]; if (c) c.classList.add("now"); }, 100);

// ---- Keys
const NAMES = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right", " ": "space", Escape: "escape", Enter: "enter", Home: "home", End: "end", Delete: "delete", Backspace: "backspace", PageUp: "pageup", PageDown: "pagedown", F1: "f1", F2: "f2", F3: "f3", F4: "f4", "+": "=" };
function keyName(ev) {
  let k = NAMES[ev.key]; const digit = /^Digit(\d)$/.exec(ev.code || ""), c = ev.ctrlKey || ev.metaKey;
  if (!k) k = digit && ev.shiftKey ? digit[1] : ev.key.length === 1 ? ev.key.toLowerCase() : null; if (!k || ev.altKey) return null;
  return (c ? "ctrl+" : "") + (ev.shiftKey && k !== "=" ? "shift+" : "") + k;
}
let pasteMoved = false;
document.addEventListener("keydown", ev => {
  const k = keyName(ev), t = document.activeElement, field = t && /^(SELECT|INPUT)$/.test(t.tagName) && t.type !== "checkbox"; if (!k) return;
  if (field && !/^(escape|f\d)$/.test(k)) return;
  if (k === "ctrl+v" || k === "ctrl+shift+v") { pasteMoved = k === "ctrl+shift+v"; return; }   // the paste event below brings the text
  const zone = t && t.parentNode && t.parentNode.dataset ? t.parentNode.dataset.zone || null : null, row = t && t.parentNode && t.parentNode.getAttribute && t.parentNode.getAttribute("role") === "toolbar" ? t.parentNode : null;
  if (row && /^(left|right|home|end)$/.test(k)) { const l = [...row.children], i = l.indexOf(t), n = k === "home" ? 0 : k === "end" ? l.length - 1 : i + (k === "left" ? -1 : 1); if (l[n]) { l[i].tabIndex = -1; l[n].tabIndex = 0; l[n].focus(); } ev.preventDefault(); return; }
  if (!zone && /^(enter|space)$/.test(k)) return;   // these press the button
  audio(); const evs = CS.key(G, k, zone); if (evs) { ev.preventDefault(); run(evs); }
});
document.addEventListener("paste", ev => { const t = document.activeElement; if (t && t.tagName === "INPUT" && t.type === "text") return; ev.preventDefault(); const evs = CS.key(G, pasteMoved ? "ctrl+shift+v" : "ctrl+v", null, (ev.clipboardData ? ev.clipboardData.getData("text/plain") : "").slice(0, 5000)); pasteMoved = false; run(evs || []); });
// The phone closed the app while you chose a place or a file; Android finished the work, and this is the answer.
window.appLate = (ok, data) => run(CS.act(G, "saved", !ok ? "Sorry, the file could not be saved." : data === "yes" ? "The file is saved." : "Not saved."));
window.appBack = () => { const v = CS.view(G); if (v.back) { act(v.back); return true; } return false; };
window.appPause = () => { if (G.playing) { act("play"); } };

// ---- A test, for the test build: builds, copies, pastes, plays and trains through the buttons and keys.
window.appSelfTest = async () => {
  const wait = ms => new Promise(r => setTimeout(r, ms)), must = (ok, what) => { if (!ok) throw new Error(what); };
  const shot = async n => { await wait(150); await host.call("shot", { name: n }).catch(() => {}); };
  const click = re => { const b = [...document.querySelectorAll("main button")].find(x => re.test(x.textContent)); must(b, "button " + re + " on " + shownId); b.focus(); b.click(); };
  const press = (key, o) => document.activeElement.dispatchEvent(new KeyboardEvent("keydown", Object.assign({ key, bubbles: true, cancelable: true }, o))), now = () => CST.write(CS.loop(G).chords, CS.loop(G)), label = () => document.activeElement.getAttribute("aria-label") || "";
  must(now() === "C Am F G", "first loop " + now()); must(/^C major, 1 of 4/.test(label()), "focus on the first chord: " + label()); await shot("s1-loop");
  const box = document.querySelector("[data-zone=loop]"); press("ArrowRight"); must(/^A minor, 2 of 4/.test(label()), "right: " + label()); press("ArrowUp"); must(/^B diminished, 2 of 4/.test(label()), "up: " + label()); must(box.isConnected, "the row stays"); press("ArrowDown"); press("3"); must(now() === "C Am Em F G" && /^E minor, 3 of 5/.test(label()), "3 adds: " + now() + " " + label());
  press(" "); must(G.playing && player.cur, "plays"); await wait(300); must(document.querySelector(".now"), "marked"); must(position() > 0.1, "it moves: " + position()); const p = position(); press("ArrowUp"); await wait(300); must(position() > p, "goes on from the same place"); press("ArrowDown"); await wait(150); press(" "); must(!player.cur, "stops");
  press("a", { ctrlKey: true }); await shot("s2-chosen"); press("c", { ctrlKey: true }); press("End"); await wait(50); if (WINDOWS) must(/^Chord Snap loop: .* C Am Em F G$/.test(await host.call("clipRead", {})), "the clipboard");
  act("paste"); await wait(120); must(CS.loop(G).chords.length === 10, "pasted: " + now()); press("z", { ctrlKey: true }); must(CS.loop(G).chords.length === 5, "undone");
  const dt = new DataTransfer(); dt.setData("text/plain", "Dm7 G7:2"); document.activeElement.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true })); must(/Dm7 G7:2/.test(now()), "pasted words: " + now());
  click(/^Change up/); must(document.activeElement.textContent === "Change up", "the focus stays on the button");
  press("e"); must(shownId === "build", "builder"); await shot("s3-builder"); const s = document.querySelectorAll("select")[1]; s.focus(); s.value = "m9"; s.dispatchEvent(new Event("change")); must(G.draft.c.kind === "m9", "kind"); must(document.activeElement.tagName === "SELECT", "stays on the list");
  document.querySelector("[data-zone=keys] [tabindex='0']").focus(); press("ArrowRight"); press("Enter"); must(G.draft.c.notes, "own notes"); await shot("s4-own"); click(/^A\. Add it/); must(shownId === "loop" && label(), "back at the row");
  click(/^C\. Ready-made chords/); press("ArrowDown"); await shot("s5-chords"); press("Enter"); must(G.at > 0, "added"); press("Escape"); click(/^R\. Ready-made loops/); await shot("s6-ready"); press("Enter"); await wait(100); must(player.cur, "ready loop plays"); click(/^N\. Open it/); must(CS.loop(G).name === "Four chord pop", "opened");
  for (const a of ["sound", "type", "mine", "export", "settings", "help"]) { act("page:" + a); await shot("s7-" + a); } if (WINDOWS) { act("page:export"); click(/^W\./); await wait(1500); must(/^Saved as/.test(G.saved || ""), "saved: " + G.saved); click(/^M\./); await wait(400); must(/\.mid/.test(G.saved), "midi: " + G.saved); }
  act("page:train"); await shot("s8-train"); for (const e of CS.EX) { act("page:train"); act("ex:" + e.id); await wait(60); await shot("s9-" + e.id); if (e.id === "echo") { CS.loop(G).chords = JSON.parse(JSON.stringify(G.q.want.chords)); act("q:check"); } else act("q:" + G.q.list.indexOf(G.q.a)); must(G.train[e.id].right === 1, "right answer in " + e.id); } await shot("s9-answer");
  act("page:loop"); act("set:contrast", true); act("set:large", true); await shot("s10-contrast"); must(JSON.parse(localStorage.getItem(KEY)).loops.length === 2, "saved loops");
  return "OK " + G.loops.length + " loops, " + now();
};
run(CS.start(G));
