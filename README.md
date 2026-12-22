# Fastest Phone Normalizer

[![make.fun](https://make.fun/badge/u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984.svg)](https://make.fun/c/u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984?ref=z9221bm1)
[![rank](https://make.fun/badge/u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984/pumagin/u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984/rank.svg)](https://make.fun/c/u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984?ref=z9221bm1)
[![reward](https://make.fun/badge/u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984/pumagin/u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984/reward.svg)](https://make.fun/c/u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984?ref=z9221bm1)

Node 22 program (`main.ts`) that normalizes messy international phone
numbers to E.164 form, one answer per input line (`INVALID` when a line
cannot be normalized under the rules). It reads the single `.in` file in
`$MAKEFUN_INPUT_DIR` (default `/input`) and writes the matching `.out`
file in `$MAKEFUN_OUTPUT_DIR` (default `/output`).

It implements the seven reading steps exactly: a trailing extension
(`x`, `ext`, `ext.`, `extension` or `#` plus 1-6 digits) is dropped,
noise characters are removed, the `+` / `00` / `011` / bare-trunk /
ten-digit North American / bare calling-code cases apply in that order,
then the 46-code table decides the trunk prefix and the allowed national
lengths (Italy keeps its leading 0, `+1` national numbers start 2-9).
For speed the file is scanned once as raw bytes with no per-line strings
or regular expressions, digits collect in a reused scratch array, calling
codes resolve through packed integer lookup tables, and answers are
written into one preallocated buffer in a single write.

Run: `node main.ts`
