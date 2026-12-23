// What the GnuCOBOL test and the GPU test both run.
import fs from 'node:fs';

const dir = new URL('programs/', import.meta.url);
/** The programs that calls.cob CALLs, by PROGRAM-ID. */
export const called = Object.fromEntries(fs.readdirSync(dir).map(f => [f.replace('.cob', ''), fs.readFileSync(new URL(f, dir), 'utf8')]));
/** Values for A and B. */
export const INPUTS = [[1, 2], [-2.5, 0.75], [3, -1], [0, 0], [2.9, 2.9], [-1, 7], [4, 5], [2, 0.125]];
