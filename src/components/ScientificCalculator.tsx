import { useState, useCallback, useEffect } from 'react';
import { Delete, X } from 'lucide-react';
import { AngleMode, evaluateExpression, formatCalcResult } from '../utils/mathParser';

interface ScientificCalculatorProps {
  onClose?: () => void;
  title?: string;
}

export function ScientificCalculator({
  onClose,
  title = 'Scientific Calculator',
}: ScientificCalculatorProps) {
  const [expr, setExpr] = useState('');
  const [display, setDisplay] = useState('0');
  const [error, setError] = useState<string | null>(null);
  const [angleMode, setAngleMode] = useState<AngleMode>('DEG');
  const [ans, setAns] = useState(0);
  const [memory, setMemory] = useState(0);
  const [justEvaluated, setJustEvaluated] = useState(false);

  const append = useCallback(
    (token: string) => {
      setError(null);
      setExpr((prev) => {
        if (justEvaluated && /^[0-9.(πe]/.test(token)) {
          setJustEvaluated(false);
          return token;
        }
        if (justEvaluated && /^[+\-*/^]/.test(token)) {
          setJustEvaluated(false);
          return `Ans${token}`;
        }
        setJustEvaluated(false);
        return prev + token;
      });
    },
    [justEvaluated]
  );

  const clearAll = useCallback(() => {
    setExpr('');
    setDisplay('0');
    setError(null);
    setJustEvaluated(false);
  }, []);

  const backspace = useCallback(() => {
    setError(null);
    setExpr((prev) => prev.slice(0, -1));
    setJustEvaluated(false);
  }, []);

  const evaluate = useCallback(() => {
    const source = expr.trim() || display;
    if (!source) return;
    try {
      const value = evaluateExpression(source, angleMode, ans);
      const formatted = formatCalcResult(value);
      setAns(value);
      setDisplay(formatted);
      setExpr(formatted);
      setError(null);
      setJustEvaluated(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Math error');
      setDisplay('Error');
    }
  }, [expr, display, angleMode, ans]);

  const handleMemory = (action: 'M+' | 'M-' | 'MR' | 'MC') => {
    try {
      if (action === 'MC') {
        setMemory(0);
        return;
      }
      if (action === 'MR') {
        append(formatCalcResult(memory));
        return;
      }
      const val = expr.trim() ? evaluateExpression(expr, angleMode, ans) : Number(display) || 0;
      if (!Number.isFinite(val)) return;
      setMemory((prev) => (action === 'M+' ? prev + val : prev - val));
      setAns(val);
      setDisplay(formatCalcResult(val));
      setJustEvaluated(true);
      setError(null);
    } catch {
      setError('Invalid memory value');
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (/^[0-9.+\-*/()^%!]$/.test(e.key)) {
        append(e.key);
      } else if (e.key === 'Backspace') {
        backspace();
      } else if (e.key === 'Enter' || e.key === '=') {
        e.preventDefault();
        evaluate();
      } else if (e.key === 'Escape') {
        clearAll();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [append, backspace, evaluate, clearAll]);

  const btnBase =
    'flex items-center justify-center rounded-md border border-[#E2E8F0] text-xs font-semibold transition active:scale-[0.97] select-none h-9';
  const btnFunc = `${btnBase} bg-[#F6F8FB] text-[#0B1F3A] hover:bg-[#E2E8F0]`;
  const btnNum = `${btnBase} bg-white text-[#0B1F3A] text-sm hover:bg-[#F6F8FB]`;
  const btnOp = `${btnBase} bg-[#EEF2F7] text-[#0B1F3A] text-sm font-bold hover:bg-[#DCE4EE]`;

  return (
    <div
      className="w-full rounded-xl border border-[#CBD5E1] bg-white shadow-sm overflow-hidden"
      data-testid="scientific-calculator"
    >
      <div className="flex items-center justify-between bg-[#0B1F3A] px-3.5 py-2.5 text-white">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold tracking-wide">{title}</span>
          <button
            type="button"
            onClick={() => setAngleMode((m) => (m === 'DEG' ? 'RAD' : 'DEG'))}
            className="rounded bg-[#D4A017] px-2 py-0.5 text-[10px] font-bold text-[#0B1F3A] hover:bg-[#EAB308]"
            aria-label="Toggle DEG or RAD angle mode"
          >
            {angleMode}
          </button>
          {memory !== 0 && (
            <span className="rounded bg-white/15 px-1.5 py-0.5 text-[10px] font-mono">M</span>
          )}
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-white/80 hover:bg-white/10 hover:text-white"
            aria-label="Close calculator"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <div className="p-3">
        <div className="mb-3 rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-2 text-right">
          <div className="min-h-[18px] truncate font-mono text-xs text-[#64748B]">
            {expr || ' '}
          </div>
          <div
            className={`mt-0.5 truncate font-mono text-xl font-bold tabular-nums ${
              error ? 'text-red-600' : 'text-[#0B1F3A]'
            }`}
            data-testid="calc-display"
          >
            {display}
          </div>
          {error && <div className="text-[10px] text-red-600 truncate">{error}</div>}
        </div>

        {/* Memory & Controls */}
        <div className="grid grid-cols-5 gap-1.5 mb-1.5">
          <button type="button" onClick={() => handleMemory('MC')} className={btnFunc}>
            MC
          </button>
          <button type="button" onClick={() => handleMemory('MR')} className={btnFunc}>
            MR
          </button>
          <button type="button" onClick={() => handleMemory('M+')} className={btnFunc}>
            M+
          </button>
          <button type="button" onClick={() => handleMemory('M-')} className={btnFunc}>
            M-
          </button>
          <button
            type="button"
            onClick={clearAll}
            className={`${btnBase} bg-red-50 border-red-200 text-red-700 hover:bg-red-100`}
          >
            AC
          </button>
        </div>

        {/* Scientific Row 1 */}
        <div className="grid grid-cols-5 gap-1.5 mb-1.5">
          <button type="button" onClick={() => append('sin(')} className={btnFunc}>
            sin
          </button>
          <button type="button" onClick={() => append('cos(')} className={btnFunc}>
            cos
          </button>
          <button type="button" onClick={() => append('tan(')} className={btnFunc}>
            tan
          </button>
          <button type="button" onClick={() => append('log(')} className={btnFunc}>
            log
          </button>
          <button type="button" onClick={() => append('ln(')} className={btnFunc}>
            ln
          </button>
        </div>

        {/* Scientific Row 2 */}
        <div className="grid grid-cols-5 gap-1.5 mb-1.5">
          <button type="button" onClick={() => append('asin(')} className={btnFunc}>
            sin⁻¹
          </button>
          <button type="button" onClick={() => append('acos(')} className={btnFunc}>
            cos⁻¹
          </button>
          <button type="button" onClick={() => append('atan(')} className={btnFunc}>
            tan⁻¹
          </button>
          <button type="button" onClick={() => append('sqrt(')} className={btnFunc}>
            √
          </button>
          <button type="button" onClick={() => append('^')} className={btnFunc}>
            xʸ
          </button>
        </div>

        {/* Scientific Row 3 */}
        <div className="grid grid-cols-5 gap-1.5 mb-1.5">
          <button type="button" onClick={() => append('(')} className={btnFunc}>
            (
          </button>
          <button type="button" onClick={() => append(')')} className={btnFunc}>
            )
          </button>
          <button type="button" onClick={() => append('^2')} className={btnFunc}>
            x²
          </button>
          <button type="button" onClick={() => append('1/(')} className={btnFunc}>
            1/x
          </button>
          <button type="button" onClick={() => append('%')} className={btnFunc}>
            %
          </button>
        </div>

        {/* Digits & Basic Ops */}
        <div className="grid grid-cols-5 gap-1.5">
          <button type="button" onClick={() => append('7')} className={btnNum}>
            7
          </button>
          <button type="button" onClick={() => append('8')} className={btnNum}>
            8
          </button>
          <button type="button" onClick={() => append('9')} className={btnNum}>
            9
          </button>
          <button type="button" onClick={() => append('÷')} className={btnOp}>
            ÷
          </button>
          <button
            type="button"
            onClick={backspace}
            className={`${btnBase} bg-amber-50 border-amber-200 text-amber-900 hover:bg-amber-100`}
            aria-label="Delete last character"
          >
            <Delete className="h-3.5 w-3.5" />
          </button>

          <button type="button" onClick={() => append('4')} className={btnNum}>
            4
          </button>
          <button type="button" onClick={() => append('5')} className={btnNum}>
            5
          </button>
          <button type="button" onClick={() => append('6')} className={btnNum}>
            6
          </button>
          <button type="button" onClick={() => append('×')} className={btnOp}>
            ×
          </button>
          <button type="button" onClick={() => append('π')} className={btnFunc}>
            π
          </button>

          <button type="button" onClick={() => append('1')} className={btnNum}>
            1
          </button>
          <button type="button" onClick={() => append('2')} className={btnNum}>
            2
          </button>
          <button type="button" onClick={() => append('3')} className={btnNum}>
            3
          </button>
          <button type="button" onClick={() => append('-')} className={btnOp}>
            −
          </button>
          <button type="button" onClick={() => append('e')} className={btnFunc}>
            e
          </button>

          <button type="button" onClick={() => append('0')} className={btnNum}>
            0
          </button>
          <button type="button" onClick={() => append('.')} className={btnNum}>
            .
          </button>
          <button type="button" onClick={() => append('e')} className={btnFunc} title="Scientific notation e.g. 2e3">
            EXP
          </button>
          <button type="button" onClick={() => append('+')} className={btnOp}>
            +
          </button>
          <button
            type="button"
            onClick={() => append('Ans')}
            className={`${btnFunc} text-[11px]`}
          >
            Ans
          </button>
        </div>

        <button
          type="button"
          onClick={evaluate}
          data-testid="calc-equals"
          className="mt-2 flex h-10 w-full items-center justify-center rounded-lg bg-[#0B1F3A] text-sm font-bold text-[#FDE047] transition hover:bg-[#132E54] active:scale-[0.99]"
        >
          = Calculate
        </button>
      </div>
    </div>
  );
}
