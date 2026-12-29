// SPDX-License-Identifier: AGPL-3.0-or-later
// Chord Snap for Linux: GTK 3, run with GJS. Copyright (C) 2026 Carol and Josh (jhdrummer3).
// The app itself (snap.js) and its sounds (synth.js) are shared with Windows, Android and the web, in ../www.
// This file shows the pages, plays with GStreamer, speaks, copies, pastes and saves.
imports.gi.versions.Gtk = "3.0";
imports.gi.versions.Gdk = "3.0";
imports.gi.versions.Atk = "1.0";
const { Gtk, Gdk, GLib, Gio, Atk } = imports.gi;
const System = imports.system;
let Gst = null;
try { imports.gi.versions.Gst = "1.0"; Gst = imports.gi.Gst; Gst.init(null); } catch (e) { Gst = null; }

const APP_ID = "org.sona.ChordSnap";
const HERE = GLib.path_get_dirname(System.programPath || System.programInvocationName);
const WWW = GLib.build_filenamev([HERE, "..", "www"]);
const SILENT = !!GLib.getenv("BP_SILENT");   // tests: no speech, and every sound goes to a silent output
function readText(path) { const [, bytes] = GLib.file_get_contents(path); return new TextDecoder().decode(bytes); }
const { CST, CSY, CS } = (0, eval)(["theory.js", "synth.js", "library.js", "snap.js"].map(f => readText(GLib.build_filenamev([WWW, f]))).join("\n;\n") + "\n;({ CST, CSY, CS })");

// ---- Files
const CONFIG_DIR = GLib.build_filenamev([GLib.get_user_config_dir(), "chord-snap"]), SAVE = GLib.build_filenamev([CONFIG_DIR, "save.json"]);
const CACHE_DIR = GLib.build_filenamev([GLib.get_user_cache_dir(), "chord-snap", String(new Gio.Credentials().get_unix_pid())]);
const MUSIC_DIR = GLib.build_filenamev([GLib.get_user_special_dir(GLib.UserDirectory.DIRECTORY_MUSIC) || GLib.build_filenamev([GLib.get_home_dir(), "Music"]), "Chord Snap"]);
function loadSave() { try { return JSON.parse(readText(SAVE)); } catch (e) { return null; } }
function writeSave(v) { try { GLib.mkdir_with_parents(CONFIG_DIR, 0o700); GLib.file_set_contents(SAVE + ".new", JSON.stringify(v)); GLib.rename(SAVE + ".new", SAVE); } catch (e) { logError(e, "not saved"); } }
function screenReaderRunning() { try { const [, out] = GLib.spawn_command_line_sync("pgrep -f -i -c /linda-|orca"); return parseInt(new TextDecoder().decode(out), 10) > 0; } catch (e) { return false; } }

// ---- Speaking: through your screen reader, or with the computer's own voice
class Speaker {
  constructor() {
    this.pipe = null; this.proc = null; this.waiting = {}; this.next = 1;
    if (SILENT) return;
    try {
      this.proc = Gio.Subprocess.new(["python3", GLib.build_filenamev([HERE, "speak_helper.py"])], Gio.SubprocessFlags.STDIN_PIPE | Gio.SubprocessFlags.STDOUT_PIPE);
      this.pipe = this.proc.get_stdin_pipe(); this.out = new Gio.DataInputStream({ base_stream: this.proc.get_stdout_pipe() }); this.listen();
    } catch (e) { this.proc = null; }
  }
  listen() {
    this.out.read_line_async(GLib.PRIORITY_DEFAULT, null, (s, r) => {
      let line = null; try { [line] = s.read_line_finish_utf8(r); } catch (e) { line = null; }
      if (line === null) { for (const k in this.waiting) this.waiting[k](); this.waiting = {}; return; }
      const m = /^DONE (\d+)$/.exec(line); if (m && this.waiting[m[1]]) { const f = this.waiting[m[1]]; delete this.waiting[m[1]]; f(); }
      this.listen();
    });
  }
  send(line) { if (!this.pipe) return; try { this.pipe.write_all(new TextEncoder().encode(line + "\n"), null); } catch (e) { this.pipe = null; } }
  say(text, urgent, rate) { this.send("SAY " + Math.round(175 * (rate || 1)) + " " + (urgent ? 1 : 0) + " " + String(text).replace(/\s+/g, " ")); }
  // The screen reader says it (on Sona, Linda takes it from the agent speech socket). The helper falls back to the computer voice.
  reader(text, rate) {
    return new Promise(res => {
      if (!this.pipe) { GLib.timeout_add(GLib.PRIORITY_DEFAULT, SILENT ? 10 : 400, () => { res(); return false; }); return; }
      const id = String(this.next++); this.waiting[id] = res;
      this.send("READER " + id + " " + Math.round(175 * (rate || 1)) + " " + String(text).replace(/\s+/g, " "));
    });
  }
  read(text, rate, pitch) {
    return new Promise(res => {
      if (!this.pipe) { GLib.timeout_add(GLib.PRIORITY_DEFAULT, SILENT ? 10 : 400, () => { res(); return false; }); return; }
      const id = String(this.next++); this.waiting[id] = res;
      this.send("READP " + id + " " + Math.round(175 * (rate || 1)) + " " + Math.round(pitch || 0) + " " + String(text).replace(/\s+/g, " "));
    });
  }
  stop() { this.send("STOP"); }
  close() { this.stop(); if (this.proc) this.proc.force_exit(); }
}

// ---- Sound, with GStreamer. Everything is made by synth.js as uncompressed WAV files in the cache folder.
class Sounds {
  constructor(win) { this.win = win; this.ok = Gst !== null && Gst.ElementFactory.find("playbin") !== null; this.idle = []; this.shots = new Set(); this.n = 0; this.cur = null; this.coming = null; this.rounds = 0; this.joins = 0; if (this.ok) GLib.mkdir_with_parents(CACHE_DIR, 0o700); }
  volume() { return this.win.G.S.volume / 80; }
  bin() { const pb = Gst.ElementFactory.make("playbin", null); if (pb && SILENT) { const sink = Gst.ElementFactory.make("fakesink", null); sink.set_property("sync", true); pb.set_property("audio-sink", sink); } return pb; }
  file(data, kind) { this.n = (this.n + 1) % 40; const p = GLib.build_filenamev([CACHE_DIR, kind + this.n + ".wav"]); GLib.file_set_contents(p, CSY.wavFloat(data)); return p; }
  // Players are used again, so a long evening never runs out of open files.
  shot(path, vol) {
    let pb = this.idle.pop();
    if (!pb) { pb = this.bin(); if (!pb) return null; const bus = pb.get_bus(); bus.add_signal_watch(); bus.connect("message", (_b, m) => { if (m.type === Gst.MessageType.EOS || m.type === Gst.MessageType.ERROR) this.halt(pb); }); }
    if (this.shots.size > 10) this.halt(this.shots.values().next().value);
    pb.set_property("uri", GLib.filename_to_uri(path, null)); pb.set_property("volume", Math.min(1.5, vol)); this.shots.add(pb); pb.set_state(Gst.State.PLAYING); return pb;
  }
  halt(pb) { if (!pb || !this.shots.has(pb)) return; this.shots.delete(pb); pb.set_state(Gst.State.NULL); this.idle.push(pb); if (this.note === pb) this.note = null; }
  notes(e) { if (!this.ok) return; if (this.note) this.halt(this.note); this.note = this.shot(this.file(CSY.notes(e.notes, e.inst), "note"), this.volume()); }
  ui(name) { if (!this.ok) return; const p = GLib.build_filenamev([CACHE_DIR, "ui-" + name + ".wav"]); if (!GLib.file_test(p, GLib.FileTest.EXISTS)) GLib.file_set_contents(p, CSY.wavFloat(CSY.ui(name))); this.shot(p, this.volume() * 0.7); }
  // The loop plays as GStreamer segments, so one round goes into the next without a gap. When you change it
  // while it plays, the new one is made ready first, and goes on at the same beat.
  play(L, keep) {
    if (this.timer) { GLib.source_remove(this.timer); this.timer = 0; }
    if (keep && this.cur) { this.timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 70, () => { this.timer = 0; this.begin(L, true); return false; }); return; }
    this.stop(); this.begin(L, false);
  }
  begin(L, keep) {
    if (!this.ok) return; if (this.note) this.halt(this.note);
    const data = CSY.render(L), end = Math.floor(data.l.length * Gst.SECOND / CSY.RATE), pb = this.bin(); if (!pb) return;
    const l = { pb, end, tempo: L.tempo, path: this.file(data, "loop"), going: false }, bus = l.bus = pb.get_bus();
    pb.set_property("uri", GLib.filename_to_uri(l.path, null)); pb.set_property("volume", Math.min(1.5, this.volume())); bus.add_signal_watch(); this.drop(this.coming); this.coming = l;
    const seek = (flags, from) => pb.seek(1.0, Gst.Format.TIME, flags, Gst.SeekType.SET, from, Gst.SeekType.SET, end);
    l.watch = bus.connect("message", (_b, m) => {
      if (l.gone) return;
      if (m.type === Gst.MessageType.ASYNC_DONE && !l.going) { l.going = true; const old = this.cur; seek(Gst.SeekFlags.FLUSH | Gst.SeekFlags.SEGMENT, keep && old ? Math.floor((this.position() + 0.03) * old.tempo / L.tempo * Gst.SECOND) % end : 0); }
      else if (m.type === Gst.MessageType.ASYNC_DONE && this.coming === l) { pb.set_state(Gst.State.PLAYING); this.coming = null; const old = this.cur; this.cur = l; if (old) this.joins++; this.drop(old); }
      else if (m.type === Gst.MessageType.SEGMENT_DONE) { this.rounds++; seek(Gst.SeekFlags.SEGMENT, 0); }
      else if (m.type === Gst.MessageType.EOS) seek(Gst.SeekFlags.FLUSH | Gst.SeekFlags.SEGMENT, 0);
      else if (m.type === Gst.MessageType.ERROR) { if (this.cur === l) this.cur = null; if (this.coming === l) this.coming = null; this.drop(l); }
    });
    pb.set_state(Gst.State.PAUSED);
  }
  drop(l) { if (!l || l.gone) return; l.gone = true; l.pb.set_state(Gst.State.NULL); l.bus.disconnect(l.watch); l.bus.remove_signal_watch(); try { GLib.unlink(l.path); } catch (e) { /* gone */ } }
  position() { if (!this.cur) return 0; const [ok, t] = this.cur.pb.query_position(Gst.Format.TIME); return ok ? t / Gst.SECOND : 0; }
  loud(x) { for (const l of [this.cur, this.coming]) if (l) l.pb.set_property("volume", Math.min(1.5, this.volume() * x)); }
  stop() { if (this.timer) { GLib.source_remove(this.timer); this.timer = 0; } this.drop(this.cur); this.drop(this.coming); this.cur = this.coming = null; }
  close() { this.stop(); for (const pb of [...this.shots]) this.halt(pb); try { const d = Gio.File.new_for_path(CACHE_DIR), list = d.enumerate_children("standard::name", 0, null); let i; while ((i = list.next_file(null))) d.get_child(i.get_name()).delete(null); d.delete(null); } catch (e) { /* nothing there */ } }
}

// ---- The window
const KEYS = { Up: "up", Down: "down", Left: "left", Right: "right", KP_Up: "up", KP_Down: "down", KP_Left: "left", KP_Right: "right", space: "space", Return: "enter", KP_Enter: "enter", Escape: "escape", Home: "home", End: "end", Delete: "delete", BackSpace: "backspace", Page_Up: "pageup", Page_Down: "pagedown", F1: "f1", F2: "f2", F3: "f3", F4: "f4", minus: "-", equal: "=", plus: "=", KP_Add: "=", KP_Subtract: "-" };
class Win {
  constructor(app) {
    this.reader = !SILENT && screenReaderRunning();
    this.G = CS.newApp(loadSave(), { name: "linux", canQuit: true, position: () => this.sounds.position(), saveTo: "The file goes in " + MUSIC_DIR + "." });
    this.speaker = new Speaker(); this.sounds = new Sounds(this); this.nodes = []; this.zones = {}; this.shape = ""; this.shownPv = 0; this.spoken = [];
    this.win = new Gtk.ApplicationWindow({ application: app, title: CS.NAME, default_width: 980, default_height: 860 });
    this.css = new Gtk.CssProvider(); Gtk.StyleContext.add_provider_for_screen(Gdk.Screen.get_default(), this.css, Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION);
    const outer = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL }); this.holder = new Gtk.Stack({ vexpand: true });
    this.statusLabel = new Gtk.Label({ label: "", wrap: true, xalign: 0, margin: 8, selectable: true, lines: 3, ellipsize: 3 }); this.statusLabel.get_style_context().add_class("status");
    outer.pack_start(this.holder, true, true, 0); outer.pack_start(this.statusLabel, false, false, 0); this.win.add(outer);
    this.win.connect("key-press-event", (_w, ev) => this.onKey(ev)); this.win.connect("set-focus", (_w, w) => this.onFocus(w)); this.win.connect("delete-event", () => { this.quit(); return false; });
    this.run(CS.start(this.G)); this.win.show_all();
    this.beat = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 100, () => { this.markNow(); return true; });
  }
  mode() { const t = this.G.S.talk; return t === "auto" ? (this.reader ? "reader" : "voice") : t; }
  status(t) { this.statusLabel.set_text(t); }
  duck(text) {
    if (!this.G.S.duck || !this.sounds.cur || this.mode() === "off") return; this.sounds.loud(0.3); if (this.ducked) GLib.source_remove(this.ducked);
    this.ducked = GLib.timeout_add(GLib.PRIORITY_DEFAULT, Math.min(6000, 600 + text.split(/\s+/).length * 330), () => { this.ducked = 0; this.sounds.loud(1); return false; });
  }
  speak(text, urgent) { if (GLib.getenv("BP_SAY")) print("SAY " + text); this.spoken.push(text); if (this.spoken.length > 200) this.spoken.shift(); this.speaker.say(text, urgent, this.G.S.rate); }
  say(text, urgent, force) { this.status(text); this.duck(text); const m = this.mode(); if (m === "reader") { this.spoken.push(text); this.speaker.reader(text, this.G.S.rate); } else if (m === "voice" || force) this.speak(text, urgent); }
  name(w, name, desc) { const a = w.get_accessible(); if (a) { if (name) Atk.Object.prototype.set_name.call(a, name); if (desc) Atk.Object.prototype.set_description.call(a, desc); } return w; }
  applyStyle() {
    const S = this.G.S, size = S.large ? 24 : 17, c = S.contrast;
    this.css.load_from_data(`* { font-size: ${size}px; } .title { font-size: ${size + 10}px; font-weight: bold; } button { padding: 7px; } .cell { padding: 6px 4px; } .cell .big { font-size: ${size + 5}px; font-weight: bold; } .cell .sub { font-size: ${size - 3}px; } .key { padding: 4px 0; } .key .big { font-size: ${size - 1}px; }` + (c
      ? "window, scrolledwindow, viewport, box, grid, label { background: #000; color: #fff; } button, combobox button, entry { background: #000; color: #ffde00; border: 3px solid #ffde00; } button label, button box { background: transparent; color: inherit; } button:focus { background: #ffde00; color: #000; } .sel { border: 5px double #fff; } .now { border-bottom: 9px solid #00e5ff; }"
      : "window, viewport { background: #f3f7f7; color: #10262b; } button { background: #fff; color: #10262b; border: 2px solid #0f5c66; border-radius: 10px; } button:focus { background: #d5eef0; outline: 4px solid #b3400a; } .status { background: #d3e6e8; color: #10262b; } .main { background: #0f5c66; } .main label { color: #fff; } .main:focus { background: #08363c; } .black { background: #24363a; } .black label { color: #fff; } .black:focus label { color: #10262b; } .sel { background: #ffe2a8; border-width: 4px; } .sel label { color: #10262b; } .now { border-bottom: 9px solid #b3400a; }"));
  }
  // ---- What the app asks for
  run(evs, fromRow) {
    this.said = false; const G = this.G;
    for (const e of evs || []) {
      if (e.say) { this.say(e.say, e.urgent || !this.said, e.force); this.said = true; }
      if (e.status) this.status(e.status);
      if (e.ui) this.sounds.ui(e.ui);
      if ((e.stop || e.notes || e.play) && this.late) { GLib.source_remove(this.late); this.late = 0; }
      if (e.stop) this.sounds.stop();
      if (e.late && this.mode() !== "off") { this.late = GLib.timeout_add(GLib.PRIORITY_DEFAULT, Math.round(1900 / G.S.rate), () => { this.late = 0; if (e.notes) this.sounds.notes(e); else this.sounds.play(e.play); return false; }); continue; }
      if (e.notes) this.sounds.notes(e);
      if (e.play) this.sounds.play(e.play, e.keep);
      if (e.volume) this.sounds.loud(1);
      if (e.clip) Gtk.Clipboard.get_default(Gdk.Display.get_default()).set_text(e.clip, -1);
      if (e.save) GLib.timeout_add(GLib.PRIORITY_DEFAULT, 60, () => { this.saveFile(e); return false; });
      if (e.quit) { GLib.idle_add(GLib.PRIORITY_DEFAULT, () => { this.quit(); return false; }); }
    }
    if (G.dirty) { G.dirty = false; writeSave(G.store); }
    const style = G.S.large + "," + G.S.contrast; if (this.styled !== style) { this.styled = style; this.applyStyle(); }
    const zone = CS.takeFocus(G); this.coming = zone && !fromRow; if (G.pv !== this.shownPv) this.render(); this.coming = false;
    // From a button below the row, the focus stays there, and the chord is said.
    if (zone && fromRow) { this.roll(zone); const c = this.zones[zone] && this.zones[zone].cells[CS.zoneCur(G, zone)]; if (c && !this.said) this.say(c.it.label, true); } else if (zone) this.focusCell(zone);
  }
  act(a, value, fromRow) {
    if (a === "paste") value = this.clipText();
    this.run(CS.act(this.G, a, value, this.values()), fromRow);
  }
  clipText() { try { return String(Gtk.Clipboard.get_default(Gdk.Display.get_default()).wait_for_text() || "").slice(0, 5000); } catch (e) { return ""; } }
  values() { const v = {}; for (const n of this.nodes) if (n.entry) v[n.id] = n.entry.get_text(); return v; }
  saveFile(e) {
    let answer;
    try {
      GLib.mkdir_with_parents(MUSIC_DIR, 0o755); const dot = e.name.lastIndexOf("."), base = e.name.slice(0, dot), end = e.name.slice(dot); let file = e.name; for (let i = 2; GLib.file_test(GLib.build_filenamev([MUSIC_DIR, file]), GLib.FileTest.EXISTS); i++) file = base + " " + i + end;
      GLib.file_set_contents(GLib.build_filenamev([MUSIC_DIR, file]), e.save === "wav" ? CSY.wav24(CSY.render(e.loop, e.times, true)) : CSY.midi(e.loop, e.times)); answer = "Saved as " + file + ", in the folder Chord Snap in your music folder.";
    } catch (err) { logError(err, "save"); answer = "Sorry, the file could not be saved."; }
    this.run(CS.act(this.G, "saved", answer));
  }
  // ---- The page. When only something on it changed, only that is changed, so a screen reader stays where it is.
  cellFor(zone, i) {
    const b = new Gtk.Button({ can_focus: false }), box = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, valign: Gtk.Align.CENTER }), big = new Gtk.Label({ wrap: true, justify: 2 }), sub = new Gtk.Label({ wrap: true, justify: 2 });
    big.get_style_context().add_class("big"); sub.get_style_context().add_class("sub"); box.add(big); box.add(sub); b.add(box); b.get_style_context().add_class("cell"); if (zone === "keys") b.get_style_context().add_class("key");
    const c = { b, big, sub, i, zone, it: null }; b._cell = c; b.connect("clicked", () => this.act("cell:" + zone, c.i)); return c;
  }
  fillCell(c, it, list) {
    const left = list && c.zone !== "chords"; c.it = it; c.big.set_text(it.text); c.sub.set_text(it.sub || ""); c.sub.set_visible(!!it.sub); c.sub.set_no_show_all(!it.sub); for (const l of [c.big, c.sub]) l.set_xalign(left ? 0 : 0.5);
    this.name(c.b, it.label); const s = c.b.get_style_context(); for (const k of ["sel", "black"]) it[k] ? s.add_class(k) : s.remove_class(k);
  }
  fillZone(z, it) {
    const cur = CS.zoneCur(this.G, it.id);
    if (z.cells.length !== it.cells.length) { while (z.cells.length > it.cells.length) z.cells.pop().b.destroy(); while (z.cells.length < it.cells.length) { const c = this.cellFor(it.id, z.cells.length); z.cells.push(c); this.place(z, c, it); } }
    it.cells.forEach((x, i) => {
      const c = z.cells[i]; if (c.it && c.it.label === x.label && !!c.it.sel === !!x.sel) return;
      // The chord you are on gets a new button, so that the screen reader says its new name.
      if (i === cur && c.b.is_focus) { const n = this.cellFor(it.id, i); this.fillCell(n, x, it.list); n.b.set_can_focus(true); z.grid.remove(c.b); z.cells[i] = n; this.place(z, n, it); n.b.show_all(); this.quiet = this.said && this.mode() !== "reader"; n.b.grab_focus(); this.quiet = false; c.b.destroy(); } else this.fillCell(c, x, it.list);
    });
    this.roll(it.id);
  }
  place(z, c, it) { z.grid.attach(c.b, c.i % it.wrap, Math.floor(c.i / it.wrap), 1, 1); c.b.show_all(); }
  // One chord of the row can be reached with Tab: the one you are on.
  roll(zone) { const z = this.zones[zone]; if (!z) return null; const cur = CS.zoneCur(this.G, zone); if (z.cells[cur]) z.cells[cur].b.set_can_focus(true); z.cells.forEach((c, i) => { if (i !== cur && c.b.get_can_focus() && !c.b.is_focus) c.b.set_can_focus(false); }); return z.cells[cur]; }
  focusCell(zone) { const c = this.roll(zone); if (c) { c.b.grab_focus(); this.roll(zone); } }
  make(it, i) {
    const n = { t: it.t, id: it.id, w: null, f: null };
    if (it.t === "button") { const b = new Gtk.Button({ label: it.label }); b.get_child().set_line_wrap(true); b.get_child().set_xalign(0); b.connect("clicked", () => this.act(CS.view(this.G).items[i].act)); n.w = n.f = b; }
    else if (it.t === "text") n.w = n.f = new Gtk.Label({ wrap: true, xalign: 0, selectable: true, can_focus: true });
    else if (it.t === "check") { const c = new Gtk.CheckButton({ label: it.label, active: !!it.value }); this.name(c, it.label); c.connect("toggled", () => { if (!this.filling) this.act(it.act, c.get_active()); }); n.w = n.f = c; }
    else if (it.t === "choose") {
      const row = new Gtk.Box({ spacing: 8 }), c = new Gtk.ComboBoxText({ hexpand: true }), l = new Gtk.Label({ label: it.label + ":", xalign: 0 }); l.set_mnemonic_widget(c); this.name(c, it.label);
      c.connect("changed", () => { if (!this.filling) this.act(it.act, c.get_active_id()); }); row.pack_start(l, false, false, 0); row.pack_start(c, true, true, 0); n.w = row; n.f = c;
    } else if (it.t === "entry") {
      const row = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, spacing: 4 }), e = new Gtk.Entry({ max_length: it.long ? 2000 : 40, text: it.value || "" }), l = new Gtk.Label({ label: it.label, xalign: 0 }); l.set_mnemonic_widget(e); this.name(e, it.label); e.connect("activate", () => this.act(it.submit)); row.add(l); row.add(e); n.w = row; n.f = n.entry = e;
    } else if (it.t === "zone") { const g = new Gtk.Grid({ column_spacing: it.wrap === 12 ? 3 : 6, row_spacing: 6, column_homogeneous: true }); this.name(g, it.label); n.w = g; this.zones[it.id] = { grid: g, cells: [] }; }
    else if (it.t === "row") { const g = new Gtk.Grid({ column_spacing: 6, row_spacing: 6 }); this.name(g, it.label); n.w = g; n.row = it.items.map((b, k) => { const x = new Gtk.Button({ label: b.label, can_focus: k === 0 }); x._row = n; x.connect("clicked", () => { x.set_can_focus(true); this.act(b.act, undefined, true); }); this.name(x, b.label); g.attach(x, k % 5, Math.floor(k / 5), 1, 1); return x; }); }
    this.fill(n, it); return n;
  }
  fill(n, it) {
    this.filling = true;
    if (it.t === "button") { if (n.w.get_label() !== it.label) { n.w.set_label(it.label); n.w.get_child().set_line_wrap(true); n.w.get_child().set_xalign(0); } this.name(n.w, it.label, it.desc || (it.key && it.key.length === 1 ? "Key " + it.key.toUpperCase() : null)); const s = n.w.get_style_context(); it.main ? s.add_class("main") : s.remove_class("main"); }
    else if (it.t === "text") { n.w.set_text(it.text); this.name(n.w, it.text); }
    else if (it.t === "check") n.w.set_active(!!it.value);
    else if (it.t === "choose") {
      const o = JSON.stringify(it.options); if (n.o !== o) { n.o = o; n.f.remove_all(); for (const [id, text] of it.options) n.f.append(String(id), text); }
      n.f.set_active_id(String(it.value));
      // Ask for the list's accessible parts now, so a screen reader hears its first entry (Sona's LESSONS.md).
      try { const pa = n.f.get_popup_accessible(), menu = pa && pa.get_widget ? pa.get_widget() : null; if (menu) { menu.get_accessible(); menu.get_children().forEach(c => c.get_accessible()); } } catch (e) { /* older GTK */ }
    } else if (it.t === "zone") { this.name(n.w, it.label); this.fillZone(this.zones[it.id], it); }
    this.filling = false;
  }
  render() {
    const G = this.G, v = CS.view(G); this.shownPv = G.pv; this.win.set_title(v.title + " - " + CS.NAME);
    const shape = v.id + "|" + v.lines.length + "|" + v.items.map(i => i.t + ":" + (i.t === "button" || i.t === "zone" || i.t === "entry" ? "" : i.act || i.label || "")).join(",") + (v.id === "quiz" ? G.q.n + "" + G.q.done : "");
    if (shape === this.shape) { this.title.set_text(v.title); v.lines.forEach((t, i) => { if (this.lines[i].get_text() !== t) { this.lines[i].set_text(t); this.name(this.lines[i], t); } }); v.items.forEach((it, i) => this.fill(this.nodes[i], it)); return; }
    const focused = this.win.get_focus(), had = v.id === this.shownId && focused ? this.nodes.findIndex(n => focused === n.w || focused.is_ancestor(n.w)) : -1; this.shape = shape; this.shownId = v.id; this.zones = {};
    const box = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, spacing: 8, margin: 16 }); this.title = new Gtk.Label({ label: v.title, wrap: true, xalign: 0 }); this.title.get_style_context().add_class("title"); box.add(this.title);
    this.lines = v.lines.map(t => { const l = new Gtk.Label({ label: t, wrap: true, xalign: 0, selectable: true, can_focus: true }); this.name(l, t); box.add(l); return l; });
    this.nodes = v.items.map((it, i) => this.make(it, i)); for (const n of this.nodes) box.add(n.w);
    const scroll = new Gtk.ScrolledWindow({ hscrollbar_policy: Gtk.PolicyType.NEVER }), view = new Gtk.Viewport(); view.add(box); view.set_focus_vadjustment(scroll.get_vadjustment()); box.set_focus_vadjustment(scroll.get_vadjustment()); scroll.add(view); this.scroll = scroll;
    // Nothing has the focus while the pages change places, so nothing is read that you did not go to.
    this.quiet = true; this.win.set_focus(null); const old = this.holder.get_children(); this.holder.add(scroll); scroll.show_all(); this.holder.set_visible_child(scroll); for (const c of old) c.destroy(); this.win.set_focus(null); this.quiet = false;
    this.name(box, v.title); box.get_accessible().set_role(Atk.Role.PANEL); if (this.pageId !== v.id && this.pageId && !this.said && this.mode() === "voice") { this.speak(v.title, true); this.said = true; } this.pageId = v.id;
    const zone = v.items.find(i => i.t === "zone"), z = zone && this.roll(zone.id);
    const to = v.id === "quiz" ? this.nodes[v.items.findIndex(i => i.main)].f : had >= 0 && this.nodes[had] ? this.nodes[had].f || (z && z.b) : v.id === "type" ? this.nodes[0].entry : zone && zone.list ? z.b : (this.nodes.find(n => n.f) || {}).f;
    if (to && !this.coming) to.grab_focus();
    // GTK selects all of a label's text when it is shown; nobody asked for that.
    const labels = this.lines.concat(this.nodes.filter(n => n.t === "text").map(n => n.w)); GLib.idle_add(GLib.PRIORITY_DEFAULT, () => { if (this.scroll === scroll && !this.closed) for (const l of labels) { try { l.select_region(0, 0); } catch (e) { /* gone */ } } return false; });
  }
  onFocus(w) {
    if (!w) return; const c = w._cell; if (c && !this.filling) { CS.landed(this.G, c.zone, c.i); }
    if (this.quiet) return; let node = w; while (node && !(node instanceof Gtk.ComboBoxText) && node.get_parent && !(node.get_parent() instanceof Gtk.Box) && node.get_parent()) node = node.get_parent(); if (node instanceof Gtk.ComboBoxText) w = node;
    const acc = w.get_accessible(); let t = acc ? Atk.Object.prototype.get_name.call(acc) || "" : ""; if (w instanceof Gtk.CheckButton) t += w.get_active() ? ", on" : ", off"; if (w instanceof Gtk.ComboBoxText) t += ", " + (w.get_active_text() || ""); if (w instanceof Gtk.Entry) t += ", " + (w.get_text() || "empty");
    if (!t) return; if (this.sounds.cur) this.duck(t); if (this.mode() === "voice") this.speak(t, !this.said);
  }
  // The chord that sounds now is marked in the picture.
  markNow() { const z = this.zones.loop, P = this.G.playing, i = z && this.sounds.cur && P && P.of === "loop" ? CS.slotAt(P.L, this.sounds.position()) : -1; if (z) z.cells.forEach((c, k) => { const s = c.b.get_style_context(); k === i ? s.add_class("now") : s.remove_class("now"); }); this.now = i; }
  // ---- Keys
  onKey(ev) {
    const [, val] = ev.get_keyval(), [, code] = ev.get_keycode(), state = ev.get_state()[1], name = Gdk.keyval_name(val) || "", ctrl = !!(state & Gdk.ModifierType.CONTROL_MASK), shift = !!(state & Gdk.ModifierType.SHIFT_MASK); if (state & Gdk.ModifierType.MOD1_MASK) return false;
    let k = KEYS[name] || (name.length === 1 ? name.toLowerCase() : /^KP_\d$/.test(name) ? name[3] : null); if (shift && code >= 10 && code <= 18) k = String(code - 9); if (!k) return false;
    k = (ctrl ? "ctrl+" : "") + (shift && k !== "=" ? "shift+" : "") + k; return this.press(k);
  }
  press(k) {
    const w = this.win.get_focus(), cell = w && w._cell; if (w instanceof Gtk.Entry && !/^(escape|f\d)$/.test(k)) return false;
    if (w instanceof Gtk.Label && /^ctrl\+c$/.test(k) && w.get_selection_bounds()[0]) return false;
    if (w && w._row && /^(left|right|home|end)$/.test(k)) { const l = w._row.row, i = l.indexOf(w), n = k === "home" ? 0 : k === "end" ? l.length - 1 : i + (k === "left" ? -1 : 1); if (l[n]) { l[n].set_can_focus(true); l[n].grab_focus(); l[i].set_can_focus(false); } return true; }
    if (!cell && /^(enter|space)$/.test(k)) return false;   // these press the button
    const evs = CS.key(this.G, k, cell ? cell.zone : null, /v$/.test(k) && /^ctrl/.test(k) ? this.clipText() : undefined); if (!evs) return false; this.run(evs); return true;
  }
  quit() { if (this.closed) return; this.closed = true; if (this.beat) GLib.source_remove(this.beat); if (this.late) GLib.source_remove(this.late); if (this.ducked) GLib.source_remove(this.ducked); this.sounds.close(); this.speaker.close(); writeSave(this.G.store); this.win.destroy(); }
}

// A check for tests: builds, copies, pastes, plays, saves and trains through the window's own buttons and keys.
async function selfTest(w) {
  const G = w.G, must = (ok, what) => { if (!ok) throw new Error(what); }, pause = ms => new Promise(r => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => { r(); return false; }));
  const shots = GLib.getenv("BP_SHOTS"), shot = async name => { if (!shots) return; await pause(200); const gw = w.win.get_window(), pb = Gdk.pixbuf_get_from_window(gw, 0, 0, gw.get_width(), gw.get_height()); if (pb) pb.savev(GLib.build_filenamev([shots, name + ".png"]), "png", [], []); };
  const now = () => CST.write(CS.loop(G).chords, CS.loop(G)), label = () => { const f = w.win.get_focus(); return f ? Atk.Object.prototype.get_name.call(f.get_accessible()) || "" : "nothing"; };
  const find = re => { const n = w.nodes.find(x => x.t === "button" && re.test(x.w.get_label())); must(n, "button " + re + " on " + w.shownId); return n.w; }, click = re => { const b = find(re); b.grab_focus(); b.clicked(); };
  must(now() === "C Am F G", "first loop"); must(/^C major, 1 of 4/.test(label()), "focus on the first chord: " + label()); await shot("k1-loop");
  w.press("right"); must(/^A minor, 2 of 4/.test(label()), "right: " + label()); w.press("up"); must(/^B diminished, 2 of 4/.test(label()), "up: " + label()); w.press("down"); w.press("3"); must(now() === "C Am Em F G" && /^E minor, 3 of 5/.test(label()), "3 adds: " + now() + " " + label());
  G.loops[G.cur].tempo = 240; w.press("space"); await pause(900); if (w.sounds.ok) { must(w.sounds.cur, "plays"); const p = w.sounds.position(); must(p > 0.4 && p < 1.2, "time goes on: " + p); must(w.now >= 0, "marked"); w.press("up"); await pause(500); must(w.sounds.joins === 1, "changed while it plays"); const p2 = w.sounds.position(); must(p2 > p + 0.25 && p2 < p + 1, "goes on at the same beat: " + p + " " + p2); w.press("down"); await pause(5500); must(w.sounds.rounds >= 1, "goes round"); must(w.sounds.cur && w.sounds.joins === 2, "still playing"); w.press("space"); must(!w.sounds.cur, "stops"); }
  w.press("ctrl+a"); await shot("k2-chosen"); w.press("ctrl+c"); w.press("end"); must(/^Chord Snap loop: .* C Am Em F G$/.test(w.clipText()), "clipboard: " + w.clipText()); w.press("ctrl+v"); must(CS.loop(G).chords.length === 10, "pasted: " + now()); w.press("ctrl+z"); must(CS.loop(G).chords.length === 5, "undone");
  Gtk.Clipboard.get_default(Gdk.Display.get_default()).set_text("Dm7 G7:2", -1); w.press("ctrl+v"); must(/Dm7 G7:2/.test(now()), "pasted words: " + now());
  const row = w.nodes.find(n => n.row).row; row[0].grab_focus(); row[0].clicked(); must(w.win.get_focus() === row[0], "the focus stays on the button"); w.press("right"); must(label() === "Change down", "along the buttons: " + label());
  w.press("e"); must(w.shownId === "build", "builder"); await shot("k3-builder"); const kind = w.nodes[1].f; kind.grab_focus(); kind.set_active_id("m9"); must(G.draft.c.kind === "m9", "kind"); w.focusCell("keys"); w.press("right"); must(/ (low|middle|high)/.test(label()), "piano: " + label()); w.press("enter"); must(G.draft.c.notes, "own notes"); must(w.win.get_focus()._cell, "stays on the piano"); await shot("k4-own"); click(/^A\. Add it/); must(w.shownId === "loop" && w.win.get_focus()._cell, "back at the row");
  click(/^C\. Ready-made chords/); must(w.win.get_focus()._cell, "on the list"); w.press("down"); await shot("k5-chords"); w.press("enter"); w.press("escape"); click(/^R\. Ready-made loops/); must(/^Four chord pop\./.test(label()), "ready: " + label()); await shot("k6-ready"); w.press("enter"); await pause(300); if (w.sounds.ok) must(w.sounds.cur, "ready loop plays"); click(/^N\. Open it/); must(CS.loop(G).name === "Four chord pop", "opened"); must(/^C major, 1 of 4/.test(label()), "on its first chord: " + label());
  for (const a of ["sound", "type", "mine", "export", "settings", "help"]) { w.act("page:" + a); await shot("k7-" + a); }
  w.act("page:export"); click(/^W\./); await pause(900); must(/^Saved as Four chord pop\.wav/.test(G.saved || ""), "saved: " + G.saved); click(/^M\./); await pause(300); must(/\.mid/.test(G.saved), "midi"); const [, wav] = GLib.file_get_contents(GLib.build_filenamev([MUSIC_DIR, "Four chord pop.wav"])); must(wav.length > 1e6, "a real file");
  w.act("page:train"); await shot("k8-train"); for (const e of CS.EX) { w.act("page:train"); w.act("ex:" + e.id); await shot("k9-" + e.id); if (e.id === "echo") { CS.loop(G).chords = JSON.parse(JSON.stringify(G.q.want.chords)); w.act("q:check"); } else w.act("q:" + G.q.list.indexOf(G.q.a)); must(G.train[e.id].right === 1, "right answer in " + e.id); }
  w.act("page:loop"); w.act("set:contrast", true); w.act("set:large", true); await shot("k10-contrast"); must(JSON.parse(readText(SAVE)).loops.length === 2, "saved loops"); must(w.spoken.some(t => /^A minor, 2 of 4/.test(t)), "the voice says the chords");
  print("SELFTEST OK " + G.loops.length + " loops, went round " + w.sounds.rounds + " times, changed while playing " + w.sounds.joins + " times, " + w.spoken.length + " lines spoken"); w.quit();
}
const app = new Gtk.Application({ application_id: APP_ID, flags: Gio.ApplicationFlags.FLAGS_NONE });
let main = null;
app.connect("activate", () => {
  if (main) { main.win.present(); return; } main = new Win(app);
  if (GLib.getenv("BP_SELFTEST")) GLib.timeout_add(GLib.PRIORITY_DEFAULT, 400, () => { selfTest(main).catch(e => { print("SELFTEST FAILED " + e + "\n" + e.stack); main.quit(); }); return false; });
});
app.run([System.programInvocationName].concat(ARGV));
