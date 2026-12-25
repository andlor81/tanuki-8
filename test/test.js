// Run with: node test/test.js
require('../core.js'); require('../programs.js');
const assert = require('assert');
const { Machine, assemble } = Tanuki, { demos, missions, checkMission } = TanukiPrograms;

// [source, expected A B C D, Z, C]. Useful for checking a port, too.
const cpu = [
  ['LD A,200\nADD A,100\nHLT', [44, 0, 0, 0], 0, 1],
  ['LD A,5\nSUB A,5\nHLT', [0, 0, 0, 0], 1, 0],
  ['LD A,3\nSUB A,5\nHLT', [254, 0, 0, 0], 0, 1],
  ['LD A,3\nCMP A,5\nHLT', [3, 0, 0, 0], 0, 1],
  ['LD A,$81\nSHR A\nHLT', [64, 0, 0, 0], 0, 1],
  ['LD A,$81\nSHL A\nHLT', [2, 0, 0, 0], 0, 1],
  ['LD A,255\nINC A\nHLT', [0, 0, 0, 0], 1, 0],
  ['LD A,0\nDEC A\nHLT', [255, 0, 0, 0], 0, 0],
  ['LD A,$FF\nLD B,1\nADD A,1\nADC B,1\nHLT', [0, 3, 0, 0], 0, 0],
  ['LD A,$F0\nLD B,$0F\nXOR A,B\nHLT', [255, 15, 0, 0], 0, 0],
  ['LD C,2\nLD A,[t+C]\nST A,[$400]\nLD D,[$400]\nHLT\nt: .byte 7,8,9', [9, 0, 2, 9], 0, 0],
  ['CALL f\nLD B,7\nHLT\nf: LD A,9\nPUSH A\nPOP C\nRET', [9, 7, 9, 0], 0, 0],
];
for (const [src, regs, z, c] of cpu) {
  const a = assemble(src), m = new Machine();
  assert.deepEqual(a.errors, [], src);
  m.load(a.bytes); m.runFrame();
  assert.deepEqual([[...m.r], m.z, m.c, m.halted, m.fault], [regs, z, c, true, ''], src);
}

// Mistakes are reported, on the right line.
for (const src of ['FOO A', 'LD Z,1', 'LD A,300', 'JMP nowhere', 'ADD A,[5]', 'ST A,5', 'A: NOP', 'HLT 3', '.org 9999', 'LD A,'])
  assert.equal(assemble('NOP\n' + src).errors[0]?.line, 1, src);

// Demos run for 30 seconds without a fault, and rewinding restores the machine.
for (const d of demos) {
  const a = assemble(d.src), m = new Machine();
  assert.deepEqual(a.errors, [], d.id);
  m.load(a.bytes);
  for (let i = 0; i < 900; i++) { m.runFrame(); m.tick(1 << (i >> 5 & 3)); assert.equal(m.fault, '', d.id); }
  if (m.halted) continue;
  const snap = () => [...m.r, m.pc, m.sp, m.z, m.c, m.seed, ...m.mem.slice(0, 0x6F0), ...m.mem.slice(0x700)];
  const before = snap(), count = m.count;
  for (let i = 0; i < 4; i++) { m.runFrame(); m.tick(); }
  while (m.count > count) assert(m.back());
  assert.deepEqual(snap(), before, d.id);
}

// An empty program solves no mission. (Solutions are left out on purpose.)
for (const q of missions) assert.notEqual(checkMission(q, assemble(q.src).bytes), '', q.id);
console.log('All tests passed');
