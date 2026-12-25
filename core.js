// Tanuki-8: the machine and its assembler. No DOM in here, so it also runs in Node.
//
// Memory (2 KB)   $000-$3FF program   $400-$4FF data   $500-$5FF stack
//                 $600-$6EF data      $6F0-$6FF ports  $700-$7FF screen (16x16, RGB332)
(function (root) {
const MEM = 0x800, STACK = 0x500, KEYS = 0x6F0, RND = 0x6F1, FRAME = 0x6F2, SCREEN = 0x700;

// Operand formats, and how many bytes an instruction of that format takes.
//   -   nothing            r   one register         rr  two registers
//   ri  register, value    a   address              ra  register, [address]
//   rx  register, [address + register]
const SIZE = { '-': 1, r: 2, rr: 2, ri: 3, a: 3, ra: 4, rx: 4 };

// The opcode of an instruction is simply its position in this list.
const OPS = [
  ['NOP', '-'], ['HLT', '-'], ['SYNC', '-'], ['RET', '-'],
  ['LD', 'ri'], ['LD', 'rr'], ['LD', 'ra'], ['LD', 'rx'], ['ST', 'ra'], ['ST', 'rx'],
  ['ADD', 'rr'], ['ADD', 'ri'], ['ADC', 'rr'], ['ADC', 'ri'], ['SUB', 'rr'], ['SUB', 'ri'],
  ['SBC', 'rr'], ['SBC', 'ri'], ['CMP', 'rr'], ['CMP', 'ri'], ['AND', 'rr'], ['AND', 'ri'],
  ['OR', 'rr'], ['OR', 'ri'], ['XOR', 'rr'], ['XOR', 'ri'],
  ['INC', 'r'], ['DEC', 'r'], ['SHL', 'r'], ['SHR', 'r'], ['PUSH', 'r'], ['POP', 'r'],
  ['JMP', 'a'], ['JZ', 'a'], ['JNZ', 'a'], ['JC', 'a'], ['JNC', 'a'], ['CALL', 'a'],
];
const CODE = {};
OPS.forEach(([name, fmt], i) => { CODE[name + ' ' + fmt] = i; });
const NAMES = new Set(OPS.map(o => o[0]));
const REGS = { A: 0, B: 1, C: 2, D: 3 };

// ---------------------------------------------------------------- machine
const HIST = 1 << 18; // how many instructions can be undone

class Machine {
  constructor(history = true) {
    this.mem = new Uint8Array(MEM);
    this.r = new Uint8Array(4);
    this.readHeat = new Uint8Array(MEM);
    this.writeHeat = new Uint8Array(MEM);
    if (history) this.h = {
      regs: new Uint32Array(HIST), state: new Uint32Array(HIST), seed: new Uint16Array(HIST),
      frame: new Uint8Array(HIST), a0: new Int16Array(HIST), a1: new Int16Array(HIST),
      v0: new Uint8Array(HIST), v1: new Uint8Array(HIST),
    };
    this.load([]);
  }

  load(bytes, seed = 0xACE1) {
    this.mem.fill(0); this.mem.set(bytes);
    this.r.fill(0); this.readHeat.fill(0); this.writeHeat.fill(0);
    this.pc = 0; this.sp = 0xFF; this.z = 0; this.c = 0;
    this.waiting = false; this.halted = false; this.fault = '';
    this.seed = seed; this.count = 0; this.kept = 0;
  }

  // Called 30 times a second: releases SYNC and refreshes the ports.
  tick(keys = 0) {
    this.waiting = false;
    this.mem[KEYS] = keys;
    this.mem[FRAME]++;
  }

  read(a) {
    a &= MEM - 1;
    if (a === RND) { // 16-bit xorshift
      let s = this.seed;
      s ^= s << 7; s &= 0xFFFF; s ^= s >> 9; s ^= s << 8; s &= 0xFFFF;
      this.seed = s; this.mem[RND] = s >> 4;
    }
    this.readHeat[a] = 255;
    return this.mem[a];
  }

  write(a, v) {
    a &= MEM - 1;
    if (this.h) {
      const i = this.count % HIST, h = this.h;
      if (h.a0[i] < 0) { h.a0[i] = a; h.v0[i] = this.mem[a]; }
      else { h.a1[i] = a; h.v1[i] = this.mem[a]; }
    }
    this.mem[a] = v; this.writeHeat[a] = 255;
  }

  push(v) { this.write(STACK + this.sp, v); this.sp = (this.sp - 1) & 255; }
  pop() { this.sp = (this.sp + 1) & 255; return this.read(STACK + this.sp); }

  // Runs one instruction. Returns false when there is nothing to run.
  step() {
    if (this.halted || this.waiting) return false;
    const { mem, r } = this, M = MEM - 1, pc = this.pc;
    if (this.h) {
      const i = this.count % HIST, h = this.h;
      h.regs[i] = r[0] | r[1] << 8 | r[2] << 16 | r[3] << 24;
      h.state[i] = pc | this.sp << 11 | this.z << 19 | this.c << 20;
      h.seed[i] = this.seed; h.frame[i] = mem[FRAME]; h.a0[i] = h.a1[i] = -1;
    }
    const op = mem[pc], info = OPS[op];
    if (!info) { this.halted = true; this.fault = pc < 0x400 ? `$${hex(op)} at $${hex(pc, 3)} is not an instruction.` : `it ran past the program into the data at $${hex(pc, 3)}. Is a HLT or JMP missing?`; return false; }
    const b1 = mem[(pc + 1) & M], b2 = mem[(pc + 2) & M], b3 = mem[(pc + 3) & M];
    const d = (b1 >> 4) & 3, s = b1 & 3, fmt = info[1];
    this.pc = (pc + SIZE[fmt]) & M;
    const val = fmt === 'rr' ? r[s] : b2;
    const addr = fmt === 'a' ? b1 | b2 << 8 : (b2 | b3 << 8) + (fmt === 'rx' ? r[s] : 0);
    const flags = n => { this.c = n >> 8 & 1; this.z = (n & 255) === 0 ? 1 : 0; return n; };
    const jump = yes => { if (yes) this.pc = addr & M; };

    switch (info[0]) {
      case 'NOP': break;
      case 'HLT': this.halted = true; break;
      case 'SYNC': this.waiting = true; break;
      case 'LD': r[d] = fmt[1] === 'a' || fmt[1] === 'x' ? this.read(addr) : val; break;
      case 'ST': this.write(addr, r[d]); break;
      case 'ADD': r[d] = flags(r[d] + val); break;
      case 'ADC': r[d] = flags(r[d] + val + this.c); break;
      case 'SUB': r[d] = flags(r[d] - val); break;
      case 'SBC': r[d] = flags(r[d] - val - this.c); break;
      case 'CMP': flags(r[d] - val); break;
      case 'AND': r[d] = flags(r[d] & val); break;
      case 'OR': r[d] = flags(r[d] | val); break;
      case 'XOR': r[d] = flags(r[d] ^ val); break;
      case 'INC': r[d]++; this.z = r[d] === 0 ? 1 : 0; break;
      case 'DEC': r[d]--; this.z = r[d] === 0 ? 1 : 0; break;
      case 'SHL': r[d] = flags(r[d] << 1); break;
      case 'SHR': { const out = r[d] & 1; r[d] >>= 1; this.c = out; this.z = r[d] === 0 ? 1 : 0; break; }
      case 'PUSH': this.push(r[d]); break;
      case 'POP': r[d] = this.pop(); break;
      case 'JMP': jump(true); break;
      case 'JZ': jump(this.z); break;
      case 'JNZ': jump(!this.z); break;
      case 'JC': jump(this.c); break;
      case 'JNC': jump(!this.c); break;
      case 'CALL': this.push(this.pc >> 8); this.push(this.pc & 255); jump(true); break;
      case 'RET': { const lo = this.pop(); this.pc = (lo | this.pop() << 8) & M; break; }
    }
    this.count++;
    if (this.kept < HIST) this.kept++;
    return true;
  }

  // Undoes one instruction. Returns false when history runs out.
  back() {
    if (!this.h || !this.kept) return false;
    this.kept--; this.count--;
    const i = this.count % HIST, h = this.h, g = h.regs[i], s = h.state[i];
    if (h.a1[i] >= 0) this.mem[h.a1[i]] = h.v1[i];
    if (h.a0[i] >= 0) this.mem[h.a0[i]] = h.v0[i];
    this.r[0] = g; this.r[1] = g >> 8; this.r[2] = g >> 16; this.r[3] = g >> 24;
    this.pc = s & 2047; this.sp = s >> 11 & 255; this.z = s >> 19 & 1; this.c = s >> 20 & 1;
    this.seed = h.seed[i]; this.mem[FRAME] = h.frame[i];
    this.waiting = this.halted = false; this.fault = '';
    return true;
  }

  // Runs until SYNC, HLT or the budget is spent. Returns the instructions used.
  runFrame(budget = 40000) {
    let n = 0;
    while (n < budget && this.step()) n++;
    return n;
  }
}

// -------------------------------------------------------------- assembler
const hex = (n, w = 2) => n.toString(16).toUpperCase().padStart(w, '0');

const SYMBOLS = { SCREEN, KEYS, RND, FRAME };

function assemble(source) {
  const symbols = Object.assign(Object.create(null), SYMBOLS), errors = [], items = [];
  const bytes = new Uint8Array(MEM), lineOf = new Int16Array(MEM).fill(-1), addrOf = [];
  let pc = 0, top = 0;
  const lines = source.split('\n');

  const evaluate = text => {
    const t = text.trim();
    if (!t) throw 'A value is missing';
    let total = 0, sign = 1, rest = t, first = true;
    while (rest) {
      let m;
      if (!first) {
        if (!(m = /^\s*([+-])\s*/.exec(rest))) throw `Can't read "${t}"`;
        sign = m[1] === '-' ? -1 : 1; rest = rest.slice(m[0].length);
      } else if ((m = /^-\s*/.exec(rest))) { sign = -1; rest = rest.slice(m[0].length); }
      first = false;
      if ((m = /^(?:\$|0x)([0-9a-f]+)\b/i.exec(rest))) total += sign * parseInt(m[1], 16);
      else if ((m = /^%([01]+)\b/.exec(rest))) total += sign * parseInt(m[1], 2);
      else if ((m = /^\d+\b/.exec(rest))) total += sign * parseInt(m[0], 10);
      else if ((m = /^'(.)'/.exec(rest))) total += sign * m[1].charCodeAt(0);
      else if ((m = /^[a-z_]\w*/i.exec(rest))) {
        if (!(m[0] in symbols)) throw `"${m[0]}" is not defined`;
        total += sign * symbols[m[0]];
      } else throw `Can't read "${t}"`;
      rest = rest.slice(m[0].length);
    }
    return total;
  };
  const define = (name, value) => {
    if (name.toUpperCase() in REGS) throw `"${name}" is a register, so it can't be a name`;
    if (name in symbols) throw `"${name}" is already defined`;
    symbols[name] = value;
  };
  const reg = t => REGS[t.toUpperCase()];
  const guard = (line, fn) => { try { fn(); } catch (e) { if (typeof e !== 'string') throw e; errors.push({ line, text: e }); } };

  // Pass 1: find out where everything goes.
  lines.forEach((raw, line) => guard(line, () => {
    let text = raw.replace(/;.*$/, '').trim(), m;
    if ((m = /^([a-z_]\w*)\s*:/i.exec(text))) { define(m[1], pc); text = text.slice(m[0].length).trim(); }
    if (!text) return;
    if ((m = /^([a-z_]\w*)\s*=\s*(.+)$/i.exec(text))) return define(m[1], evaluate(m[2]));
    if ((m = /^\.org\s+(.+)$/i.exec(text))) {
      const to = evaluate(m[1]);
      if (to < 0 || to >= MEM) throw 'That address is outside memory ($000 to $7FF)';
      pc = to; return;
    }
    if ((m = /^\.byte\s+(.+)$/i.exec(text))) {
      const parts = m[1].split(',');
      items.push({ line, at: pc, data: parts }); addrOf[line] = pc; pc += parts.length;
    } else {
      m = /^(\S+)\s*(.*)$/.exec(text);
      const name = m[1].toUpperCase(), args = m[2] ? m[2].split(',').map(a => a.trim()) : [];
      if (!NAMES.has(name)) throw `"${m[1]}" is not an instruction`;
      let fmt, x = null;
      if (!args.length) fmt = '-';
      else if (args.length === 1) fmt = CODE[name + ' a'] !== undefined ? 'a' : 'r';
      else if (args.length === 2) {
        if ((x = /^\[(.*)\]$/.exec(args[1]))) {
          const parts = x[1].split('+').map(p => p.trim()), i = parts.findIndex(p => reg(p) !== undefined);
          if (i < 0) x = { addr: x[1] }; else { x = { index: reg(parts[i]) }; parts.splice(i, 1); x.addr = parts.join('+') || '0'; }
          fmt = x.index === undefined ? 'ra' : 'rx';
        } else fmt = reg(args[1]) !== undefined ? 'rr' : 'ri';
        if (name === 'ST' && !x) throw 'ST needs an address in brackets, like ST A, [SCREEN+C]';
      } else throw 'Too many operands';
      const op = CODE[name + ' ' + fmt];
      if (op === undefined) {
        const ok = OPS.filter(o => o[0] === name).map(o => o[1]);
        throw ok[0] === '-' ? `${name} takes no operand` : x ? `${name} can't use memory. LD the value into a register first` : `${name} needs ${ok[0] === 'a' ? 'one address' : ok[0] === 'r' ? 'one register' : 'two operands'}`;
      }
      if (fmt !== '-' && fmt !== 'a' && reg(args[0]) === undefined) throw `"${args[0]}" is not a register (A, B, C or D)`;
      items.push({ line, at: pc, op, fmt, args, x }); addrOf[line] = pc; pc += SIZE[fmt];
    }
    if (pc > MEM) throw 'The program runs past the end of memory';
    if (pc > top) top = pc;
  }));

  // Pass 2: all names are known, so write the bytes.
  for (const it of items) guard(it.line, () => {
    let p = it.at;
    const byte = t => {
      const v = evaluate(t);
      if (v < -128 || v > 255) throw `${v} does not fit in a byte`;
      return v & 255;
    };
    const word = v => {
      if (v < 0 || v >= MEM) throw 'That address is outside memory ($000 to $7FF)';
      bytes[p++] = v & 255; bytes[p++] = v >> 8;
    };
    if (it.data) { for (const d of it.data) bytes[p++] = byte(d); return; }
    for (let i = 0; i < SIZE[it.fmt]; i++) lineOf[p + i] = it.line;
    bytes[p++] = it.op;
    const d = it.fmt === '-' || it.fmt === 'a' ? 0 : reg(it.args[0]);
    switch (it.fmt) {
      case 'r': bytes[p++] = d << 4; break;
      case 'rr': bytes[p++] = d << 4 | reg(it.args[1]); break;
      case 'ri': bytes[p++] = d << 4; bytes[p++] = byte(it.args[1]); break;
      case 'a': word(evaluate(it.args[0])); break;
      case 'ra': case 'rx': bytes[p++] = d << 4 | (it.x.index || 0); word(evaluate(it.x.addr)); break;
    }
  });
  errors.sort((a, b) => a.line - b.line);
  return { bytes, errors, lineOf, addrOf, size: top, symbols };
}

root.Tanuki = { Machine, assemble, hex, OPS, NAMES, SIZE, MEM, STACK, KEYS, RND, FRAME, SCREEN, HIST };
})(typeof window === 'undefined' ? globalThis : window);
