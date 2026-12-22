// Fastest Phone Normalizer: one E.164 answer (or INVALID) per input line.
// Reads the single .in file in $MAKEFUN_INPUT_DIR (default /input) and
// writes the matching .out file in $MAKEFUN_OUTPUT_DIR (default /output).
// The whole file is scanned as raw bytes: no per-line strings, no regex,
// digits of the current line collect in one reused 64-byte scratch array,
// and answers go straight into one preallocated output buffer.

import { readdirSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";

// Calling-code table from the rules: code, allowed national lengths as a
// bit mask (bit L set means length L is allowed), trunk flag (1 = a single
// leading 0 of the national part is dropped, 0 = no trunk prefix).
const TABLE = [
  1, 1024, 0, // 10
  20, 1792, 1, // 8,9,10
  27, 512, 1, // 9
  30, 1024, 0,
  31, 512, 1,
  32, 768, 1, // 8,9
  33, 512, 1,
  34, 512, 0,
  39, 4032, 0, // Italy: 6..11, keeps its leading 0
  40, 512, 1,
  41, 512, 1,
  44, 1536, 1, // 9,10
  45, 256, 0, // 8
  46, 896, 1, // 7,8,9
  47, 256, 0,
  48, 512, 0,
  49, 4032, 1, // 6..11
  51, 768, 1,
  52, 1024, 0,
  55, 3072, 1, // 10,11
  56, 512, 0,
  60, 1792, 1,
  61, 512, 1,
  64, 1792, 1,
  65, 256, 0,
  66, 768, 1,
  81, 1536, 1,
  82, 1792, 1,
  84, 1536, 1,
  86, 3072, 1,
  90, 1024, 1,
  91, 1024, 1,
  92, 1536, 1,
  94, 512, 1,
  212, 512, 1,
  234, 1280, 1, // 8,10 (not 9)
  254, 512, 1,
  351, 512, 0,
  353, 896, 1, // 7,8,9
  380, 512, 1,
  420, 512, 0,
  852, 256, 0,
  886, 768, 1,
  966, 512, 1,
  971, 768, 1,
  972, 768, 1,
];

// Packed lookup by code value: mask in the low bits, trunk flag at bit 12.
// No code in the table is a prefix of another, so trying the 1-, 2- then
// 3-digit value in that order finds at most one.
const two = new Int32Array(100);
const three = new Int32Array(1000);
for (let i = 0; i < TABLE.length; i += 3) {
  const packed = TABLE[i + 1] | (TABLE[i + 2] << 12);
  if (TABLE[i] < 10) continue; // code 1 is handled inline
  if (TABLE[i] < 100) two[TABLE[i]] = packed;
  else three[TABLE[i]] = packed;
}

const inDir = process.env.MAKEFUN_INPUT_DIR || "/input";
const outDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";
const name = readdirSync(inDir).find((f) => f.endsWith(".in"));
const data = readFileSync(inDir + "/" + name);

// Worst case output is an empty input line (1 byte) becoming "INVALID\n"
// (8 bytes), so eight times the input size always holds every answer.
const out = Buffer.allocUnsafe(data.length * 8 + 64);
let o = 0;
const digits = new Uint8Array(64);

function invalid() {
  out[o++] = 73; // I
  out[o++] = 78; // N
  out[o++] = 86; // V
  out[o++] = 65; // A
  out[o++] = 76; // L
  out[o++] = 73; // I
  out[o++] = 68; // D
  out[o++] = 10;
}

// Is the tail starting at i (a letter or #) a well-formed extension that
// runs to the end of the line at e? Markers: x, ext, ext., extension, #
// in any letter case, then blanks, 1-6 digits, blanks, end of line.
function extensionOk(i, e) {
  const c = data[i] | 32; // fold letters to lower case; # stays 35|32=3
  let p;
  if (data[i] === 35 || c === 120) {
    p = i + 1; // # or x
  } else if (
    c === 101 && // e
    i + 2 < e &&
    (data[i + 1] | 32) === 120 && // x
    (data[i + 2] | 32) === 116 // t
  ) {
    if (data[i + 3] === 46) p = i + 4; // ext.
    else if (
      i + 8 < e &&
      (data[i + 3] | 32) === 101 && // e
      (data[i + 4] | 32) === 110 && // n
      (data[i + 5] | 32) === 115 && // s
      (data[i + 6] | 32) === 105 && // i
      (data[i + 7] | 32) === 111 && // o
      (data[i + 8] | 32) === 110 // n
    )
      p = i + 9; // extension
    else p = i + 3; // ext
  } else {
    return false;
  }
  while (p < e && (data[p] === 32 || data[p] === 9)) p++;
  let count = 0;
  while (p < e && data[p] >= 48 && data[p] <= 57) {
    p++;
    count++;
  }
  if (count < 1 || count > 6) return false;
  while (p < e && (data[p] === 32 || data[p] === 9)) p++;
  return p === e;
}

let pos = 0;
while (pos < data.length) {
  let e = data.indexOf(10, pos);
  if (e === -1) e = data.length;
  let end = e;
  if (end > pos && data[end - 1] === 13) end--; // CR of a CR LF line end

  // Scan the number part: collect digits, note a leading +, skip noise
  // (space, tab, hyphen, dot, slash, brackets). A letter or # starts the
  // extension tail; anything else settles the line as INVALID.
  let n = 0;
  let plus = false;
  let bad = false;
  for (let i = pos; i < end; i++) {
    const c = data[i];
    if (c >= 48 && c <= 57) {
      if (n < 64) digits[n] = c - 48;
      n++;
    } else if (c === 43) {
      if (plus || n > 0) {
        bad = true;
        break;
      }
      plus = true;
    } else if (
      c === 32 || c === 9 || c === 45 || c === 46 || c === 47 ||
      c === 40 || c === 41
    ) {
      // noise, wherever it stands
    } else if (c === 35 || (c >= 65 && c <= 90) || (c >= 97 && c <= 122)) {
      if (!extensionOk(i, end)) bad = true;
      break;
    } else {
      bad = true;
      break;
    }
  }

  if (bad || n === 0 || n > 64) {
    invalid();
  } else {
    // Ordered prefix rules: +, then 00, then 011, then a bare trunk 0 is
    // INVALID, then ten digits 2-9 are North American, else the digits
    // are a calling code and national part as if a + stood in front.
    let s = 0;
    let done = false;
    if (!plus) {
      if (digits[0] === 0 && n >= 2 && digits[1] === 0) s = 2;
      else if (digits[0] === 0 && n >= 3 && digits[1] === 1 && digits[2] === 1)
        s = 3;
      else if (digits[0] === 0) {
        invalid();
        done = true;
      } else if (n === 10 && digits[0] >= 2) {
        out[o++] = 43; // +
        out[o++] = 49; // 1
        for (let i = 0; i < 10; i++) out[o++] = 48 + digits[i];
        out[o++] = 10;
        done = true;
      }
    }
    if (!done) {
      let code = 0;
      let clen = 0;
      let info = 0;
      if (s < n && digits[s] === 1) {
        code = 1;
        clen = 1;
        info = 1024;
      } else if (s + 1 < n) {
        code = digits[s] * 10 + digits[s + 1];
        info = two[code];
        clen = 2;
        if (!info && s + 2 < n) {
          code = code * 10 + digits[s + 2];
          info = three[code];
          clen = 3;
        }
      }
      if (!info) {
        invalid();
      } else {
        let ns = s + clen;
        if (info & 4096 && ns < n && digits[ns] === 0) ns++; // trunk 0
        const natLen = n - ns;
        if (
          natLen < 6 ||
          natLen > 11 ||
          !((info >> natLen) & 1) ||
          (code === 1
            ? digits[ns] < 2
            : code !== 39 && digits[ns] === 0)
        ) {
          invalid();
        } else {
          out[o++] = 43; // +
          for (let i = s; i < s + clen; i++) out[o++] = 48 + digits[i];
          for (let i = ns; i < n; i++) out[o++] = 48 + digits[i];
          out[o++] = 10;
        }
      }
    }
  }
  pos = e + 1;
}

// The output directory normally exists already; only create it if the
// first write says it does not, instead of paying for a recursive mkdir
// (a chain of stats) on every timed run.
try {
  writeFileSync(outDir + "/" + name.slice(0, -3) + ".out", out.subarray(0, o));
} catch {
  mkdirSync(outDir, { recursive: true });
  writeFileSync(outDir + "/" + name.slice(0, -3) + ".out", out.subarray(0, o));
}
