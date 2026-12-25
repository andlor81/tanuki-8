// Demo programs and missions for Tanuki-8.
(function (root) {
const demos = [
{ id: 'life', name: 'Game of Life', keys: 'Space scatters new cells.', src: `; Conway's Game of Life on a 16x16 world.
; Young cells are yellow, survivors turn red.

NEXT  = $400          ; the next generation is built here
AGE   = $600          ; generations since the last reseed
YOUNG = $FC
OLD   = $E4

seed:   LD   C, 0
        ST   C, [AGE]
s1:     LD   A, [RND]
        LD   B, 0
        CMP  A, 80        ; about one cell in three lives
        JNC  s2
        LD   B, YOUNG
s2:     ST   B, [SCREEN+C]
        INC  C
        JNZ  s1           ; C wraps to 0 after 256 cells

gen:    LD   D, 4         ; hold each generation for 4 frames
hold:   SYNC
        LD   A, [KEYS]
        AND  A, 16        ; space bar?
        JNZ  seed
        DEC  D
        JNZ  hold

        LD   A, [AGE]     ; start again after 200 generations
        INC  A
        ST   A, [AGE]
        CMP  A, 200
        JZ   seed

        LD   C, 0         ; C = the cell we are looking at
cell:   LD   B, 0         ; B = living neighbours
        LD   D, 0
look:   LD   A, [around+D]
        ADD  A, C
        LD   A, [SCREEN+A]
        CMP  A, 0
        JZ   dead
        INC  B
dead:   INC  D
        CMP  D, 8
        JNZ  look

        LD   A, [SCREEN+C]
        CMP  A, 0
        JZ   empty
        LD   A, OLD       ; alive: 2 or 3 neighbours to survive
        CMP  B, 2
        JZ   put
        CMP  B, 3
        JZ   put
        LD   A, 0
        JMP  put
empty:  CMP  B, 3         ; empty: exactly 3 to be born
        JNZ  put
        LD   A, YOUNG
put:    ST   A, [NEXT+C]
        INC  C
        JNZ  cell

copy:   LD   A, [NEXT+C]
        ST   A, [SCREEN+C]
        INC  C
        JNZ  copy
        JMP  gen

; Offsets to the eight neighbours. One row is 16 bytes.
around: .byte -17, -16, -15, -1, 1, 15, 16, 17
` },
{ id: 'snake', name: 'Snake', keys: 'Steer with the arrow keys. The edges wrap around.', src: `; Snake. The body is a ring buffer of screen positions.

BODY  = $400
HEAD  = $600          ; index of the head in BODY
TAIL  = $601
DIR   = $602          ; what to add to a position: 1, -1, 16, -16
WANT  = $603          ; direction asked for since the last move
GREEN = $1C
RED   = $E0

start:  LD   C, 0
        LD   A, 0
wipe:   ST   A, [SCREEN+C]
        INC  C
        JNZ  wipe
        ST   A, [TAIL]
        LD   B, $72       ; three cells to begin with
        LD   D, GREEN
grow:   ST   B, [BODY+C]
        ST   D, [SCREEN+B]
        INC  B
        INC  C
        CMP  C, 3
        JNZ  grow
        DEC  C
        ST   C, [HEAD]
        LD   A, 1
        ST   A, [DIR]
        ST   A, [WANT]
        CALL food

turn:   LD   D, 5         ; one move every 5 frames
wait:   SYNC
        CALL steer
        DEC  D
        JNZ  wait

        LD   A, [WANT]
        ST   A, [DIR]
        LD   C, [HEAD]
        LD   B, [BODY+C]
        ADD  A, B         ; A = new head, right for up and down
        LD   D, [DIR]
        CMP  D, 1
        JZ   side
        CMP  D, -1
        JNZ  moved
side:   AND  A, $0F       ; sideways: keep the old row
        AND  B, $F0
        OR   A, B

moved:  LD   B, [SCREEN+A]
        CMP  B, GREEN
        JZ   crash
        INC  C            ; put the new head in the ring
        ST   C, [HEAD]
        ST   A, [BODY+C]
        LD   D, GREEN
        ST   D, [SCREEN+A]
        CMP  B, RED
        JNZ  slide
        CALL food         ; ate it: keep the tail, so we grow
        JMP  turn
slide:  LD   C, [TAIL]    ; ate nothing: the tail moves up
        LD   A, [BODY+C]
        LD   D, 0
        ST   D, [SCREEN+A]
        INC  C
        ST   C, [TAIL]
        JMP  turn

crash:  LD   D, 24        ; flash, then start over
flash:  SYNC
        LD   C, 0
f1:     LD   A, [SCREEN+C]
        CMP  A, 0
        JZ   f2
        XOR  A, $E3
        ST   A, [SCREEN+C]
f2:     INC  C
        JNZ  f1
        DEC  D
        JNZ  flash
        JMP  start

; Put food on a random empty cell.
food:   LD   A, [RND]
        LD   B, [SCREEN+A]
        CMP  B, 0
        JNZ  food
        LD   B, RED
        ST   B, [SCREEN+A]
        RET

; Read the arrow keys into WANT, but never straight backwards.
steer:  LD   A, [KEYS]
        LD   B, -16
        SHR  A            ; bit 0: up
        JC   try
        LD   B, 16
        SHR  A            ; bit 1: down
        JC   try
        LD   B, -1
        SHR  A            ; bit 2: left
        JC   try
        LD   B, 1
        SHR  A            ; bit 3: right
        JC   try
        RET
try:    LD   A, [DIR]
        ADD  A, B         ; opposite directions add up to 0
        JZ   no
        ST   B, [WANT]
no:     RET
` },
{ id: 'sand', name: 'Falling sand', keys: 'Left and right move the spout.', src: `; Falling sand. When the pile reaches the top, the floor opens.

SPOUT = $600
OPEN  = $601          ; frames left with the floor open

        LD   A, 7
        ST   A, [SPOUT]

frame:  SYNC
        LD   A, [KEYS]
        LD   B, [SPOUT]
        SHR  A
        SHR  A
        SHR  A            ; bit 2: left
        JNC  notl
        DEC  B
notl:   SHR  A            ; bit 3: right
        JNC  notr
        INC  B
notr:   AND  B, 15
        ST   B, [SPOUT]

        LD   A, [OPEN]
        CMP  A, 0
        JZ   pour
        DEC  A
        ST   A, [OPEN]
        LD   A, 0         ; empty the bottom row
        LD   C, $F0
drain:  ST   A, [SCREEN+C]
        INC  C
        JNZ  drain
        JMP  fall

pour:   LD   A, [FRAME]
        AND  A, 1
        JNZ  fall         ; a new grain every other frame
        LD   A, [SCREEN+B]
        CMP  A, 0
        JZ   grain
        LD   A, 40        ; blocked: open the floor
        ST   A, [OPEN]
        JMP  fall
grain:  LD   A, [FRAME]   ; the colour drifts with time
        SHR  A
        SHR  A
        SHR  A
        SHR  A
        LD   A, [tint+A]
        ST   A, [SCREEN+B]

fall:   LD   C, $EF       ; from the second-lowest row upwards
f1:     LD   A, [SCREEN+C]
        CMP  A, 0
        JZ   next
        LD   D, C
        ADD  D, 16        ; straight down
        LD   B, [SCREEN+D]
        CMP  B, 0
        JZ   move
        LD   B, [RND]
        AND  B, 1
        JZ   right
left:   LD   B, C
        AND  B, 15
        JZ   next         ; at the left wall
        DEC  D
        JMP  slip
right:  LD   B, C
        AND  B, 15
        CMP  B, 15
        JZ   next         ; at the right wall
        INC  D
slip:   LD   B, [SCREEN+D]
        CMP  B, 0
        JNZ  next
move:   ST   A, [SCREEN+D]
        LD   A, 0
        ST   A, [SCREEN+C]
next:   DEC  C
        CMP  C, $FF
        JNZ  f1
        JMP  frame

tint:   .byte $FC, $F8, $F4, $F0, $EC, $E8, $E9, $E6
        .byte $C7, $A7, $87, $6B, $57, $5B, $7D, $BC
` },
{ id: 'ripples', name: 'Ripples', keys: 'Up and down change the direction of the waves.', src: `; Rings of colour. Two small tables do all the maths.

PHASE = $600
STEP  = $601

        LD   A, -1
        ST   A, [STEP]

frame:  SYNC
        LD   A, [KEYS]
        SHR  A            ; bit 0: up
        JNC  notup
        LD   B, -1
        ST   B, [STEP]
notup:  SHR  A            ; bit 1: down
        JNC  notdn
        LD   B, 1
        ST   B, [STEP]
notdn:  LD   A, [PHASE]
        LD   B, [STEP]
        ADD  A, B
        ST   A, [PHASE]

        LD   C, 0
dot:    LD   A, C
        AND  A, 15        ; column
        LD   B, [square+A]
        LD   A, C
        SHR  A
        SHR  A
        SHR  A
        SHR  A            ; row
        LD   D, [square+A]
        ADD  B, D         ; squared distance from the middle
        LD   A, [PHASE]
        SHR  A
        ADD  A, B
        AND  A, 31
        LD   A, [colour+A]
        ST   A, [SCREEN+C]
        INC  C
        JNZ  dot
        JMP  frame

square: .byte 14, 11, 8, 5, 3, 2, 1, 0, 0, 1, 2, 3, 5, 8, 11, 14
colour: .byte $01, $02, $03, $07, $0B, $0F, $13, $17
        .byte $1F, $5F, $9F, $DF, $FF, $FE, $FD, $FC
        .byte $F8, $F4, $F0, $EC, $E8, $E4, $E0, $C0
        .byte $C1, $A1, $A2, $82, $62, $42, $22, $01
` },
{ id: 'blank', name: 'My own program', keys: 'This one is yours. It is kept in this browser.', src: `; Your program. It runs as soon as it assembles.

        LD   C, $77       ; a position: row 7, column 7
        LD   A, $1F       ; a colour: RRRGGGBB
        ST   A, [SCREEN+C]
        HLT
` },
];

const S = root.Tanuki.SCREEN;
const lit = m => { const o = []; for (let i = 0; i < 256; i++) if (m.mem[S + i]) o.push(i); return o; };
const at = i => `row ${i >> 4}, column ${i & 15}`;
const run = (m, n, keys = 0) => { for (let i = 0; i < n; i++) { m.runFrame(); m.tick(keys); } m.runFrame(); };

// The left half of a face, for the last mission.
const PORTRAIT = [
  0, 0, 0, 0, 0, 0, 0, 0,
  0, 0, 0, 0, 0, 0, 0, 0,
  0, 0, 168, 168, 0, 0, 0, 0,
  0, 0, 168, 168, 168, 0, 0, 0,
  0, 0, 168, 168, 168, 168, 168, 168,
  0, 0, 168, 168, 168, 168, 168, 168,
  0, 168, 168, 250, 250, 168, 168, 168,
  0, 168, 250, 68, 68, 68, 250, 168,
  0, 168, 68, 68, 255, 68, 68, 250,
  0, 168, 68, 68, 68, 68, 68, 250,
  0, 250, 68, 68, 68, 68, 250, 250,
  0, 0, 250, 250, 250, 250, 250, 0,
  0, 0, 250, 250, 250, 250, 250, 250,
  0, 0, 0, 250, 250, 250, 250, 0,
  0, 0, 0, 0, 0, 250, 250, 250,
  0, 0, 0, 0, 0, 0, 0, 0,
];

// Each check gets a fresh machine with the program loaded. It returns '' for a pass, or what went wrong.
const missions = [
{ id: 'm1', name: 'First light', brief: 'Light the top-left pixel and nothing else.',
  hint: 'The screen starts at SCREEN. Any value except 0 is a colour. Finish with HLT.',
  check(m) {
    run(m, 5); const l = lit(m);
    return l.length === 1 && l[0] === 0 ? '' : !l.length ? 'The screen is still dark.' : l.includes(0) ? `The top-left pixel is on, but so are ${l.length - 1} others.` : `The first lit pixel is at ${at(l[0])}.`;
  } },
{ id: 'm2', name: 'Flood', brief: 'Fill the whole screen with one colour.',
  hint: 'Use a register as the index and INC it. After 255 it wraps to 0 and sets Z, so JNZ ends the loop.',
  check(m) {
    run(m, 5); const c = m.mem[S];
    for (let i = 0; i < 256; i++) { if (!m.mem[S + i]) return `The pixel at ${at(i)} is dark.`; if (m.mem[S + i] !== c) return `The pixel at ${at(i)} has a different colour.`; }
    return '';
  } },
{ id: 'm3', name: 'Checkerboard', brief: 'Light every second pixel, like a chessboard. The top-left pixel is on.',
  hint: 'A pixel is on when row + column is even. SHR four times turns a position into its row.',
  check(m) {
    run(m, 5);
    for (let i = 0; i < 256; i++) { const want = !((i >> 4) + i & 1); if (!!m.mem[S + i] !== want) return `The pixel at ${at(i)} should be ${want ? 'on' : 'off'}.`; }
    return '';
  } },
{ id: 'm4', name: 'Night train', brief: 'One pixel travels right along the top row, one step per frame, and comes back in on the left.',
  hint: 'SYNC waits for the next frame. Erase the old pixel before you draw the new one.',
  check(m) {
    run(m, 4); let was = null;
    for (let f = 0; f < 40; f++) {
      const l = lit(m);
      if (l.length !== 1) return `Exactly one pixel should be on in each frame. I counted ${l.length}.`;
      if (l[0] > 15) return `The pixel left the top row: ${at(l[0])}.`;
      if (was !== null && l[0] !== (was + 1 & 15)) return `The pixel went from column ${was} to column ${l[0]} in one frame.`;
      was = l[0]; m.tick(0); m.runFrame();
    }
    return '';
  } },
{ id: 'm5', name: 'Remote control', brief: 'One pixel that follows the arrow keys and stays still when no key is pressed.',
  hint: 'KEYS holds one bit per key: 1 up, 2 down, 4 left, 8 right. One row down is +16.',
  check(m) {
    run(m, 4);
    const one = () => { const l = lit(m); return l.length === 1 ? l[0] : -1; };
    let p = one(); if (p < 0) return 'Exactly one pixel should be on.';
    run(m, 10); if (one() !== p) return 'The pixel moved although no key was pressed.';
    for (const [k, name, dy, dx] of [[8, 'right', 0, 1], [4, 'left', 0, -1], [2, 'down', 1, 0], [1, 'up', -1, 0]]) {
      p = one(); let moved = false;
      for (let f = 0; f < 12 && !moved; f++) {
        m.tick(k); m.runFrame(); const q = one();
        if (q < 0) return `While holding ${name}, there should still be exactly one pixel.`;
        if (q !== p) {
          if ((q >> 4) !== ((p >> 4) + dy & 15) || (q & 15) !== ((p & 15) + dx & 15)) return `Holding ${name} moved the pixel from ${at(p)} to ${at(q)}.`;
          moved = true;
        }
      }
      if (!moved) return `Holding ${name} did nothing.`;
      run(m, 12);
    }
    return '';
  } },
{ id: 'm6', name: 'Tidy up', brief: 'Sort the 16 bytes at $400 to $40F, smallest first. Then stop with HLT.',
  hint: 'Bubble sort is fine. [$400+C] and [$401+C] are neighbours, and CMP sets carry when the first is smaller.',
  setup(m) { [143, 7, 255, 61, 0, 200, 61, 18, 99, 230, 4, 128, 77, 33, 180, 12].forEach((v, i) => { m.mem[0x400 + i] = v; }); },
  check(m) {
    for (const seed of [0, 1, 2]) {
      const data = Array.from({ length: 16 }, (_, i) => (i * 97 + seed * 53 + (i * i * 31 >> seed)) & 255);
      if (seed === 2) data.sort((a, b) => b - a);
      m.restart(); data.forEach((v, i) => { m.mem[0x400 + i] = v; });
      for (let f = 0; f < 60 && !m.halted; f++) { m.runFrame(); m.tick(0); }
      if (!m.halted) return 'The program never reached HLT.';
      data.sort((a, b) => a - b);
      for (let i = 0; i < 16; i++) if (m.mem[0x400 + i] !== data[i]) return `Byte ${i} should be ${data[i]}, but it is ${m.mem[0x400 + i]}. I test with three different lists.`;
    }
    return '';
  } },
{ id: 'm7', name: 'Mirror, mirror', brief: 'Someone left half a portrait at $400: 16 rows of 8 bytes. Draw it on the left, and its mirror image on the right.',
  hint: 'A row is 8 bytes in memory but 16 on the screen. For a column x from 0 to 15, the mirrored column 15 - x is the same as x XOR 15.',
  setup(m) { m.mem.set(PORTRAIT, 0x400); },
  check(m) {
    for (const data of [PORTRAIT, PORTRAIT.map((_, i) => (i * 73 + 11) & 255)]) {
      m.restart(); m.mem.set(data, 0x400); run(m, 5);
      for (let i = 0; i < 256; i++) {
        const x = i & 15, want = data[(i >> 4) * 8 + (x < 8 ? x : 15 - x)], got = m.mem[S + i];
        if (got !== want) return `The pixel at ${at(i)} should be ${want}, but it is ${got}.${data === PORTRAIT ? '' : ' I also test with a second picture.'}`;
      }
    }
    return '';
  } },
];
for (const m of missions) m.src = `; Mission: ${m.name}\n; ${m.brief}\n\n        \n`;

function checkMission(mission, bytes) {
  const m = new root.Tanuki.Machine(false);
  m.restart = () => m.load(bytes);
  m.restart();
  if (mission.setup) mission.setup(m);
  const res = mission.check(m);
  return m.fault ? `The machine stopped: ${m.fault}` : res;
}
root.TanukiPrograms = { demos, missions, checkMission };
})(typeof window === 'undefined' ? globalThis : window);
