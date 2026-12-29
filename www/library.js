// SPDX-License-Identifier: AGPL-3.0-or-later
// Chord Snap: the ready-made loops, and the help. The loops are common chord patterns, written as numbers so
// they fit in every key. Copyright (C) 2026 Carol and Josh (jhdrummer3).
var CSL = (function () {
"use strict";
// group, name, major or minor, the chords, speed, how it is played, drums, instrument
var LOOPS = [
  ["Pop", "Four chord pop", "major", "I V vi IV", 104, "push", "pop", "piano"],
  ["Pop", "Pop from the 6", "major", "vi IV I V", 112, "pulse", "pop", "piano"],
  ["Pop", "Fifties pop", "major", "I vi IV V", 96, "arp", "ballad", "piano"],
  ["Pop", "Hopeful climb", "major", "IV V vi I", 100, "strum", "rock", "guitar"],
  ["Pop", "Summer three", "major", "I IV V IV", 120, "strum", "rock", "guitar"],
  ["Pop", "Long way home", "major", "I V vi iii IV I IV V", 76, "arp", "ballad", "piano"],
  ["Pop", "Bittersweet four", "major", "I IV iv I", 84, "roll", "ballad", "epiano"],
  ["Rock", "Three chord rock", "major", "I I IV V", 132, "pulse", "rock", "guitar"],
  ["Rock", "Flat 7 rock", "major", "I bVII IV I", 116, "strum", "rock", "guitar"],
  ["Rock", "Power march", "minor", "i5 bVI5 bIII5 bVII5", 124, "pulse", "rock", "guitar"],
  ["Rock", "Minor rock fall", "minor", "i bVII bVI bVII", 118, "strum", "rock", "guitar"],
  ["Rock", "Stairs going down", "minor", "i bVII bVI V", 108, "strum", "rock", "guitar"],
  ["Blues", "Twelve bar blues", "major", "I7 I7 I7 I7 IV7 IV7 I7 I7 V7 IV7 I7 V7", 104, "boom", "shuffle", "piano"],
  ["Blues", "Quick change blues", "major", "I7 IV7 I7 I7 IV7 IV7 I7 I7 V7 IV7 I7 V7", 112, "pulse", "shuffle", "guitar"],
  ["Blues", "Eight bar blues", "major", "I7 V7 IV7 IV7 I7 V7 I7 V7", 84, "boom", "shuffle", "piano"],
  ["Blues", "Minor blues", "minor", "i7 i7 i7 i7 iv7 iv7 i7 i7 bVI7 V7 i7 V7", 92, "held", "swing", "epiano"],
  ["Jazz", "Two five one", "major", "ii7 V7 Imaj7 Imaj7", 116, "off", "swing", "piano"],
  ["Jazz", "Turnaround", "major", "Imaj7 vi7 ii7 V7", 124, "pulse", "swing", "piano"],
  ["Jazz", "Quick turnaround", "major", "Imaj7:2 vi7:2 ii7:2 V7:2", 108, "pulse", "swing", "epiano"],
  ["Jazz", "Minor two five one", "minor", "iih7 V7b9 i7 i7", 104, "held", "swing", "epiano"],
  ["Jazz", "Three six two five", "major", "iii7 vi7 ii7 V7", 120, "off", "swing", "piano"],
  ["Jazz", "Autumn circle", "major", "ii7 V7 Imaj7 IVmaj7 viih7 III7 vi7 vi7", 112, "held", "swing", "piano"],
  ["Gospel and soul", "Gospel walk up", "major", "I:2 I7:2 IV:2 #ivo7:2 I:2 V7:2 I:4", 76, "pulse", "ballad", "organ"],
  ["Gospel and soul", "Amen", "major", "IV I IV I", 72, "held", "ballad", "organ"],
  ["Gospel and soul", "Sunday morning", "major", "I iii7 IV V7sus4", 80, "arp", "ballad", "organ"],
  ["Gospel and soul", "Smooth soul", "major", "Imaj9 iii7 IVmaj9 V7sus4", 84, "push", "hiphop", "epiano"],
  ["Gospel and soul", "Slow jam", "minor", "i9 iv9 bVImaj7 V7#9", 70, "held", "hiphop", "epiano"],
  ["Funk and hip hop", "Two chord funk", "dorian", "i9 IV9", 106, "off", "funk", "epiano"],
  ["Funk and hip hop", "One chord groove", "minor", "i7", 100, "off", "funk", "guitar"],
  ["Funk and hip hop", "Night drive", "minor", "i7 bVImaj7 bIIImaj7 bVII", 86, "held", "hiphop", "pad"],
  ["Funk and hip hop", "Lazy loop", "major", "ii9 V13 Imaj9 vi9", 78, "held", "hiphop", "epiano"],
  ["Country and folk", "Country road", "major", "I IV I V", 112, "boom", "country", "guitar"],
  ["Country and folk", "Porch song", "major", "I V IV I", 96, "strum", "none", "guitar"],
  ["Country and folk", "Train song", "major", "I I IV I V V I I", 126, "boom", "country", "guitar"],
  ["Country and folk", "Old mountain tune", "mixolydian", "I bVII I bVII", 104, "strum", "none", "guitar"],
  ["Country and folk", "Slow waltz", "major", "I:3 IV:3 V:3 I:3", 100, "boom", "waltz", "guitar"],
  ["Around the world", "Reggae sway", "major", "I IV V IV", 78, "off", "reggae", "organ"],
  ["Around the world", "Bossa evening", "major", "Imaj7 II7 ii7 V7", 124, "push", "bossa", "guitar"],
  ["Around the world", "Spanish steps", "minor", "iv bIII bII I", 100, "strum", "none", "guitar"],
  ["Around the world", "Latin minor", "minor", "i iv V7 i", 116, "off", "bossa", "piano"],
  ["Film and calm", "Epic rise", "minor", "i bVI bIII bVII", 88, "held", "none", "strings"],
  ["Film and calm", "Famous canon", "major", "I V vi iii IV I IV V", 64, "roll", "none", "strings"],
  ["Film and calm", "Floating", "major", "Imaj7 IVmaj7", 66, "roll", "none", "pad"],
  ["Film and calm", "Lullaby", "major", "I:3 V7:3 V7:3 I:3", 84, "arp", "none", "bells"],
  ["Film and calm", "Dream steps", "major", "Imaj7 bIIImaj7 bVImaj7 bIImaj7", 72, "held", "none", "pad"],
  ["Film and calm", "Six eight sorrow", "minor", "i:3 bVI:3 bIII:3 bVII:3", 58, "roll", "six", "piano"]
].map(function (x, i) { return { id: i, group: x[0], name: x[1], mode: x[2], text: x[3], tempo: x[4], style: x[5], beat: x[6], inst: x[7] }; });
var GROUPS = LOOPS.map(function (l) { return l.group; }).filter(function (g, i, a) { return a.indexOf(g) === i; });
var HELP = [
  ["The idea", "A loop is a row of chords that goes round and round. You build the chords yourself, or take ready-made ones, or mix the two. Everything you make is saved by itself."],
  ["Moving around", "Tab goes from one part of the page to the next. Inside the row of chords, the arrow keys do the work. On a phone, touch a chord, and use the buttons below it."],
  ["In the row of chords", "Left and Right: go to another chord, and hear it. Up and Down: change this chord to the next one that belongs in the key. 1 to 7: add that chord of the key after this one. 8 adds the strong 5 with a 7 in it. Enter: hear this chord. Space: play or stop the loop."],
  ["Changing a chord quickly", "Shift with Up or Down: half a step higher or lower. K: the next kind of chord, such as major 7 or suspended. M: major or minor. I: turn the chord over, so another note is at the bottom. L: longer, and Shift L: shorter. E: open this chord in the chord builder."],
  ["Copy and paste", "Control C copies the chord, Control X cuts it, and Control V pastes it after the one you are on. Hold Shift with Left or Right to choose several, or press Control A for the whole loop. Control Shift V pastes the chords moved into the key of your loop. Control D doubles what you chose. Control with Left or Right moves a chord to another place. Delete takes it away. Control Z undoes, and Control Y does it again."],
  ["Copying to other programs", "What you copy is also text, such as C Am F G7. You can paste it in a message. And you can copy chords from a message or a website, and paste them in your loop. A number after a colon is how many beats: G7:2."],
  ["The chord builder", "Choose the note the chord starts on, the kind, the bottom note, the bass and the length. Or build it note by note: go along the piano keys with Left and Right, an octave up or down with Up and Down, and press Enter to put a note in or take it out. Chord Snap tells you what your chord is called."],
  ["Ready-made", "Ready-made chords has 26 kinds of chords on every note. Ready-made loops has " + LOOPS.length + " loops, from pop to jazz. Press Enter to hear one. Then open it as your own loop, or copy it, or paste it into the loop you have."],
  ["Train your ear", "Name the interval, the kind of chord, the number of a chord in its key, a whole loop, or a drum beat. Or play it back: hear a loop, and build it yourself. It gets harder when you do well, and gives you more of what you miss."],
  ["Keys that work on every page", "P: play or stop. W: where the loop is now. Minus and equals: slower and faster. Escape: back. F1: this help. F2: what speaks. F3: hear chords as you move, on or off. F4: speaking makes the music softer, on or off."],
  ["Keep and share", "Save as sound makes a WAV file, 24-bit, that you can play along with anywhere. Save as MIDI makes a file that music programs such as Reaper, Logic or GarageBand can open and change."]
];
return { LOOPS: LOOPS, GROUPS: GROUPS, HELP: HELP };
})();
if (typeof module !== "undefined") module.exports = CSL;
