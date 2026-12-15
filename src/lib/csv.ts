export type CsvRecord = { cells: string[]; /** 1-based line of the file where the record starts */ line: number };

/** Picks the column delimiter from the header record: the most frequent of , ; TAB outside quotes (tie -> comma). */
export function detectDelimiter(text: string): "," | ";" | "\t" {
  const counts: Record<string, number> = { ",": 0, ";": 0, "\t": 0 };
  let quoted = false;
  for (const c of text) {
    if (c === '"') quoted = !quoted;
    else if (!quoted && (c === "\n" || c === "\r")) break;
    else if (!quoted && c in counts) counts[c]++;
  }
  if (counts[","] >= counts[";"] && counts[","] >= counts["\t"]) return ",";
  return counts[";"] >= counts["\t"] ? ";" : "\t";
}

/**
 * RFC 4180 style parser: quoted fields may contain the delimiter, newlines and "" (an escaped quote).
 * Only the detected delimiter separates columns, so "M;L" stays one cell in a comma file.
 */
export function parseCsv(input: string): { records: CsvRecord[]; delimiter: string } {
  const text = input.replace(/^﻿/, "");
  const delimiter = detectDelimiter(text);
  const records: CsvRecord[] = [];
  let cells: string[] = [];
  let cur = "";
  let quoted = false;
  let line = 1;
  let startLine = 1;

  const endCell = () => {
    cells.push(cur.trim());
    cur = "";
  };
  const endRecord = () => {
    endCell();
    if (cells.some((c) => c !== "")) records.push({ cells, line: startLine });
    cells = [];
  };

  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          cur += '"';
          i++;
        } else quoted = false;
      } else {
        if (c === "\n") line++;
        cur += c;
      }
    } else if (c === '"') {
      quoted = true;
    } else if (c === delimiter) {
      endCell();
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      endRecord();
      line++;
      startLine = line;
    } else {
      cur += c;
    }
  }
  if (cur !== "" || cells.length) endRecord();
  return { records, delimiter };
}
