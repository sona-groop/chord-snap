# Chord Snap

Build chords, snap them together into loops, and train your ear. Everything works with the arrow keys and
Tab, and everything on the screen is also spoken. Made for blind and sighted musicians alike. For Windows,
Linux and Android, and it also runs in a web browser.

## Build it yourself, or take it ready-made

- **Your loop** is a row of chords that goes round without a gap. Left and Right go along the chords, and
  you hear each one. Up and Down change a chord to the next one that belongs in the key. 1 to 7 add a chord.
  Space plays. You can change the loop while it plays, and it goes on at the same beat.
- **The chord builder**: choose the note it starts on, the kind, the order of the notes, the bass and the
  length. Or go along the piano keys and put in every note yourself. Chord Snap tells you what your chord is
  called.
- **Ready-made chords**: 26 kinds of chords on every note.
- **Ready-made loops**: 46 loops, from pop, rock and blues to jazz, gospel, funk, country and film music, in
  any key.
- **Copy and paste** chords and whole loops, in one loop or from one loop to another. Control Shift V moves
  them into the key of your loop. What you copy is also text, such as `C Am F G7`, so you can send it in a
  message, or paste chords that you found somewhere else.
- 7 instruments, bass, 8 ways to play the chords, and 13 drum beats, from rock to bossa nova.
- **Save** as a 24-bit WAV file to play along with, or as MIDI for other music programs.

## Train your ear

Intervals, kinds of chords, chords in a key, whole loops, drum beats, and Play it back: hear a loop and
build it yourself. Five levels each. It gets harder when you do well, and gives you more of what you miss.

## The keys in the row of chords

- Left, Right, Home, End: go to a chord. Up, Down: change it. Shift with Up or Down: half a step.
- 1 to 7: add that chord of the key. With Shift: with a seventh. 8: the strong 5 with a 7 in it.
- K: the next kind. M: major or minor. I: turn it over. L and Shift L: longer and shorter. E: chord builder.
- Shift with Left or Right: choose several. Control A: all. Control C, X, V: copy, cut, paste. Control D: double.
- Control with Left or Right: move the chord. Delete: take it away. Control Z and Y: undo, and do again.
- Space: play or stop. Enter: hear this chord. W: where the loop is now. Minus and Equals: slower and faster.

On a phone, touch a chord, and use the buttons below the row. F1 is help on every page.

## What speaks

Your screen reader, or the computer's or phone's own voice, or nothing. The music gets softer when something
speaks. You can hear chords by name, by number in the key, or both. Large text and high contrast are there too.

Everything is saved by itself, and stays on your device. Chord Snap never uses the internet. It makes all its
own sounds; there are no recordings in it.

## Install

Every release has:

- Windows: `ChordSnap-Setup.exe`, or `ChordSnap-Windows.zip`.
- Linux: `ChordSnap-Linux-Installer.sh`. Run `bash ChordSnap-Linux-Installer.sh`. It works on Arch, Debian,
  Ubuntu, Fedora and NixOS (Sona).
- Android: `ChordSnap.apk`.
- Web: `ChordSnap-Web.zip`. Unpack it, and open `index.html`.

## Tests

`node tests/test_core.js` checks the names of all chords, copy and paste, undo, every ready-made loop, the
sound and MIDI files, the training, and many random keys. The other files in `tests` run the windows on a
hidden screen, and the Linux download on each Linux family.

Copyright (C) 2026 Carol and Josh (jhdrummer3). GNU AGPL version 3 or later.
