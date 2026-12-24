export type AngleMode = 'DEG' | 'RAD';

type Token =
  | { type: 'number'; value: number }
  | { type: 'ident'; name: string }
  | { type: 'op'; op: string }
  | { type: 'lparen' }
  | { type: 'rparen' };

function tokenize(expr: string): Token[] {
  const normalized = expr
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
    .replace(/π/g, 'pi')
    .replace(/√/g, 'sqrt')
    .replace(/\s+/g, '');

  const tokens: Token[] = [];
  let i = 0;

  while (i < normalized.length) {
    const ch = normalized[i];

    if (/[0-9.]/.test(ch)) {
      let raw = '';
      while (i < normalized.length && /[0-9.]/.test(normalized[i])) {
        raw += normalized[i];
        i += 1;
      }
      // Scientific notation e.g. 1.5e-3 or 2E4
      if (
        i < normalized.length &&
        (normalized[i] === 'e' || normalized[i] === 'E') &&
        /[0-9+-]/.test(normalized[i + 1] || '')
      ) {
        const nextAfterSign =
          normalized[i + 1] === '+' || normalized[i + 1] === '-'
            ? normalized[i + 2]
            : normalized[i + 1];
        if (/[0-9]/.test(nextAfterSign || '')) {
          raw += normalized[i];
          i += 1;
          if (normalized[i] === '+' || normalized[i] === '-') {
            raw += normalized[i];
            i += 1;
          }
          while (i < normalized.length && /[0-9]/.test(normalized[i])) {
            raw += normalized[i];
            i += 1;
          }
        }
      }
      const value = Number(raw);
      if (!Number.isFinite(value)) throw new Error('Invalid number');
      tokens.push({ type: 'number', value });
      continue;
    }

    if (/[a-zA-Z]/.test(ch)) {
      let name = '';
      while (i < normalized.length && /[a-zA-Z]/.test(normalized[i])) {
        name += normalized[i];
        i += 1;
      }
      tokens.push({ type: 'ident', name: name.toLowerCase() });
      continue;
    }

    if (ch === '(') {
      tokens.push({ type: 'lparen' });
      i += 1;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen' });
      i += 1;
      continue;
    }
    if (['+', '-', '*', '/', '^', '%', '!'].includes(ch)) {
      tokens.push({ type: 'op', op: ch });
      i += 1;
      continue;
    }

    throw new Error(`Unexpected symbol: ${ch}`);
  }

  // Insert implicit multiplication (e.g. 2pi, 2(3+4), (2)(3), 3sin(30))
  const out: Token[] = [];
  for (let idx = 0; idx < tokens.length; idx += 1) {
    const cur = tokens[idx];
    const prev = out[out.length - 1];
    if (prev) {
      const prevEndsValue =
        prev.type === 'number' ||
        prev.type === 'rparen' ||
        (prev.type === 'op' && prev.op === '!') ||
        (prev.type === 'ident' && ['pi', 'e', 'ans'].includes(prev.name));
      const curStartsValue =
        cur.type === 'lparen' || cur.type === 'ident' || cur.type === 'number';
      if (prevEndsValue && curStartsValue) {
        out.push({ type: 'op', op: '*' });
      }
    }
    out.push(cur);
  }
  return out;
}

function factorial(n: number): number {
  if (!Number.isInteger(n) || n < 0 || n > 170) {
    throw new Error('Factorial domain error');
  }
  let res = 1;
  for (let i = 2; i <= n; i += 1) res *= i;
  return res;
}

export function evaluateExpression(
  expr: string,
  angleMode: AngleMode = 'DEG',
  ans = 0
): number {
  const trimmed = expr.trim();
  if (!trimmed) throw new Error('Empty expression');
  const tokens = tokenize(trimmed);
  let pos = 0;

  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  const toRad = (v: number) => (angleMode === 'DEG' ? (v * Math.PI) / 180 : v);
  const fromRad = (v: number) => (angleMode === 'DEG' ? (v * 180) / Math.PI : v);

  function parseAddSub(): number {
    let left = parseMulDiv();
    while (peek()?.type === 'op' && (peek() as { type: 'op'; op: string }).op.match(/^[+-]$/)) {
      const op = (consume() as { type: 'op'; op: string }).op;
      const right = parseMulDiv();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseMulDiv(): number {
    let left = parsePower();
    while (peek()?.type === 'op' && ['*', '/'].includes((peek() as { type: 'op'; op: string }).op)) {
      const op = (consume() as { type: 'op'; op: string }).op;
      const right = parsePower();
      if (op === '/') {
        if (right === 0) throw new Error('Cannot divide by zero');
        left /= right;
      } else {
        left *= right;
      }
    }
    return left;
  }

  function parsePower(): number {
    const base = parseUnary();
    if (peek()?.type === 'op' && (peek() as { type: 'op'; op: string }).op === '^') {
      consume();
      const exp = parsePower(); // right-associative
      return Math.pow(base, exp);
    }
    return base;
  }

  function parseUnary(): number {
    if (peek()?.type === 'op') {
      const op = (peek() as { type: 'op'; op: string }).op;
      if (op === '+') {
        consume();
        return parseUnary();
      }
      if (op === '-') {
        consume();
        return -parseUnary();
      }
    }
    return parsePostfix();
  }

  function parsePostfix(): number {
    let val = parsePrimary();
    while (peek()?.type === 'op') {
      const op = (peek() as { type: 'op'; op: string }).op;
      if (op === '%') {
        consume();
        val /= 100;
      } else if (op === '!') {
        consume();
        val = factorial(val);
      } else {
        break;
      }
    }
    return val;
  }

  function parsePrimary(): number {
    const tok = peek();
    if (!tok) throw new Error('Incomplete expression');

    if (tok.type === 'number') {
      consume();
      return tok.value;
    }

    if (tok.type === 'lparen') {
      consume();
      const val = parseAddSub();
      if (peek()?.type !== 'rparen') throw new Error('Missing closing bracket');
      consume();
      return val;
    }

    if (tok.type === 'ident') {
      consume();
      const name = tok.name;
      if (name === 'pi') return Math.PI;
      if (name === 'e') return Math.E;
      if (name === 'ans') return ans;

      // Expect argument in parentheses or primary
      let arg: number;
      if (peek()?.type === 'lparen') {
        consume();
        arg = parseAddSub();
        if (peek()?.type !== 'rparen') throw new Error('Missing closing bracket');
        consume();
      } else {
        arg = parseUnary();
      }

      switch (name) {
        case 'sin': {
          const r = Math.sin(toRad(arg));
          return Math.abs(r) < 1e-12 ? 0 : r;
        }
        case 'cos': {
          const r = Math.cos(toRad(arg));
          return Math.abs(r) < 1e-12 ? 0 : r;
        }
        case 'tan': {
          if (angleMode === 'DEG' && Math.abs((arg % 180) - 90) < 1e-9) {
            throw new Error('Undefined tan angle');
          }
          const r = Math.tan(toRad(arg));
          return Math.abs(r) < 1e-12 ? 0 : r;
        }
        case 'asin':
          if (arg < -1 || arg > 1) throw new Error('Domain error');
          return fromRad(Math.asin(arg));
        case 'acos':
          if (arg < -1 || arg > 1) throw new Error('Domain error');
          return fromRad(Math.acos(arg));
        case 'atan':
          return fromRad(Math.atan(arg));
        case 'sqrt':
          if (arg < 0) throw new Error('Cannot take root of negative');
          return Math.sqrt(arg);
        case 'log':
          if (arg <= 0) throw new Error('Log domain error');
          return Math.log10(arg);
        case 'ln':
          if (arg <= 0) throw new Error('Ln domain error');
          return Math.log(arg);
        case 'abs':
          return Math.abs(arg);
        case 'exp':
          return Math.exp(arg);
        default:
          throw new Error(`Unknown function: ${name}`);
      }
    }

    throw new Error('Invalid expression syntax');
  }

  const result = parseAddSub();
  if (pos < tokens.length) {
    throw new Error('Unexpected trailing input');
  }
  if (!Number.isFinite(result)) {
    throw new Error('Math error');
  }
  return result;
}

export function formatCalcResult(val: number): string {
  if (!Number.isFinite(val)) return 'Error';
  if (Math.abs(val) < 1e-12) return '0';
  if (Math.abs(val) >= 1e10 || Math.abs(val) < 1e-6) {
    return val.toExponential(6).replace(/\.?0+e/, 'e');
  }
  const rounded = Number(val.toPrecision(10));
  return String(rounded);
}
