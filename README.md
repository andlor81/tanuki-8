# <img src="favicon.svg" width="32" alt=""> Tanuki-8

**[Play it in your browser](https://andlor81.github.io/tanuki-8/)**

An imaginary 8-bit computer that runs in the browser. It has four registers, 2 KB of memory, a 16×16 LED screen, an assembler, and a debugger that can step backwards.

It comes with four demos (Game of Life, Snake, falling sand, ripples) and seven programming missions with an automatic check.

## Run it locally

There is no build step and nothing to install.

```
python3 -m http.server
```

Then open http://localhost:8000.

## Files

| File | What it does |
|---|---|
| `core.js` | The machine and the assembler. No DOM, so it also runs in Node |
| `programs.js` | Demo programs, missions and their checks |
| `index.html` | The interface |
| `test/test.js` | Tests. Run them with `node test/test.js` |

## The machine

- Registers `A`, `B`, `C`, `D`: 8 bits each.
- `PC`: 11 bits, starts at `$000`.
- `SP`: 8 bits, starts at `$FF`. The stack lives at `$500 + SP` and grows down. A push writes first, then decrements.
- Flags: `Z` (the result was 0) and `C` (carry or borrow).
- All addresses wrap at 2 KB.

### Memory

| Address | Use |
|---|---|
| `$000`-`$3FF` | Program |
| `$400`-`$4FF` | Data |
| `$500`-`$5FF` | Stack |
| `$600`-`$6EF` | Data |
| `$6F0` `KEYS` | 1 up, 2 down, 4 left, 8 right, 16 space |
| `$6F1` `RND` | A new random byte on every read |
| `$6F2` `FRAME` | Frame counter |
| `$700`-`$7FF` | Screen, one byte per pixel, `%RRRGGGBB` |

### Frames

The interface calls `tick()` 30 times a second. It updates `KEYS`, increments `FRAME`, and releases a program that is waiting in `SYNC`.

### Encoding

The first byte is the opcode. If the instruction uses a register, the second byte is `(first register << 4) | second register`, with A=0, B=1, C=2, D=3. Addresses are little-endian.

| Format | Bytes after the opcode | Example |
|---|---|---|
| none | | `RET` |
| `r` | registers | `INC A` |
| `rr` | registers | `ADD A, B` |
| `ri` | registers, value | `LD A, 5` |
| `a` | address low, address high | `JMP loop` |
| `ra` | registers, address low, address high | `LD A, [$400]` |
| `rx` | registers, address low, address high | `LD A, [$400+C]` |

In format `rx`, the second register is added to the address.

### Flags

| Instructions | Z | C |
|---|---|---|
| ADD, ADC | set | carry |
| SUB, SBC, CMP | set | borrow (first operand is smaller) |
| AND, OR, XOR | set | 0 |
| SHL, SHR | set | the bit shifted out |
| INC, DEC | set | unchanged |
| all others | unchanged | unchanged |

### Opcodes

| Opcode | Instruction | Format | Bytes |
|---|---|---|---|
| `$00` | NOP | none | 1 |
| `$01` | HLT | none | 1 |
| `$02` | SYNC | none | 1 |
| `$03` | RET | none | 1 |
| `$04` | LD | `ri` | 3 |
| `$05` | LD | `rr` | 2 |
| `$06` | LD | `ra` | 4 |
| `$07` | LD | `rx` | 4 |
| `$08` | ST | `ra` | 4 |
| `$09` | ST | `rx` | 4 |
| `$0A` | ADD | `rr` | 2 |
| `$0B` | ADD | `ri` | 3 |
| `$0C` | ADC | `rr` | 2 |
| `$0D` | ADC | `ri` | 3 |
| `$0E` | SUB | `rr` | 2 |
| `$0F` | SUB | `ri` | 3 |
| `$10` | SBC | `rr` | 2 |
| `$11` | SBC | `ri` | 3 |
| `$12` | CMP | `rr` | 2 |
| `$13` | CMP | `ri` | 3 |
| `$14` | AND | `rr` | 2 |
| `$15` | AND | `ri` | 3 |
| `$16` | OR | `rr` | 2 |
| `$17` | OR | `ri` | 3 |
| `$18` | XOR | `rr` | 2 |
| `$19` | XOR | `ri` | 3 |
| `$1A` | INC | `r` | 2 |
| `$1B` | DEC | `r` | 2 |
| `$1C` | SHL | `r` | 2 |
| `$1D` | SHR | `r` | 2 |
| `$1E` | PUSH | `r` | 2 |
| `$1F` | POP | `r` | 2 |
| `$20` | JMP | `a` | 3 |
| `$21` | JZ | `a` | 3 |
| `$22` | JNZ | `a` | 3 |
| `$23` | JC | `a` | 3 |
| `$24` | JNC | `a` | 3 |
| `$25` | CALL | `a` | 3 |

Any other opcode stops the machine.

## More from the same workshop

- [Suzumushi](https://andlor81.github.io/suzumushi/): a modular synthesizer where you can see every wave
- [Arinko](https://andlor81.github.io/arinko/): an ant colony where three simple rules turn into roads
- [Nandemo](https://andlor81.github.io/nandemo/): logic puzzles with Nando, a gate with a red nose

## Credits

Machine, demos and interface written by Claude (Anthropic).
