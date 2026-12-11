/**
 * Process Time formulas: + - * / worked strictly left to right like a calculator (59 + 34 / 2 = 46),
 * with parentheses grouping first.
 * A formula's result is floored to a whole second (11 / 2 → 5); a plain number is kept as typed.
 */
export type TimeResult = { ok: true; value: number } | { ok: false; error: string };

const OPERATOR = /[+\-*/()]/;

export function isTimeFormula(text: string) {
  return OPERATOR.test(text.trim().replace(/^-/, ""));
}

export function evaluateTime(input: string): TimeResult {
  const text = input.trim();
  if (!text) return { ok: true, value: 0 };
  if (/[^\d.\s+\-*/()]/.test(text)) return { ok: false, error: "Only numbers, + - * / and ( ) are allowed" };

  const tokens = text.match(/\d*\.?\d+|\d+\.|[+\-*/()]/g) ?? [];
  if (tokens.join("") !== text.replace(/\s+/g, "")) return { ok: false, error: "Invalid number" };
  let pos = 0;
  const fail = (error: string): never => { throw new Error(error); };

  const primary = (): number => {
    const t = tokens[pos];
    if (t === undefined) return fail("Formula ends too early");
    if (t === "-") { pos++; return -primary(); }
    if (t === "+") { pos++; return primary(); }
    if (t === "(") {
      pos++;
      const v = sum();
      if (tokens[pos] !== ")") return fail("Missing closing parenthesis");
      pos++;
      return v;
    }
    if (/^[\d.]/.test(t)) { pos++; return parseFloat(t); }
    return fail(`Unexpected "${t}"`);
  };
  // Left to right: every operator applies to the running total, no * / priority.
  const sum = (): number => {
    let v = primary();
    while (tokens[pos] !== undefined && "+-*/".includes(tokens[pos]!)) {
      const op = tokens[pos++];
      const r = primary();
      if (op === "/" && r === 0) return fail("Can't divide by zero");
      v = op === "+" ? v + r : op === "-" ? v - r : op === "*" ? v * r : v / r;
    }
    return v;
  };

  try {
    const value = sum();
    if (pos < tokens.length) return { ok: false, error: tokens[pos] === ")" ? "Extra closing parenthesis" : `Unexpected "${tokens[pos]}"` };
    if (!Number.isFinite(value)) return { ok: false, error: "Invalid result" };
    if (value < 0) return { ok: false, error: "Process time can't be negative" };
    return { ok: true, value: isTimeFormula(text) ? Math.floor(value + 1e-9) : value };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
