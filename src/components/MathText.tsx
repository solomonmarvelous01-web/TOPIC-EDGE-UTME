import { memo, useEffect, useRef } from 'react';
import katex from 'katex';

interface MathInlineProps {
  latex: string;
  displayMode?: boolean;
}

const MathSegment = memo(function MathSegment({ latex, displayMode = false }: MathInlineProps) {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!ref.current) return;
    try {
      katex.render(latex, ref.current, {
        displayMode,
        throwOnError: false,
        strict: 'ignore',
        trust: false,
      });
    } catch {
      ref.current.textContent = latex;
    }
  }, [latex, displayMode]);

  return <span ref={ref} className={displayMode ? 'block my-2 overflow-x-auto' : 'inline'} />;
});

interface MathTextProps {
  text: string;
  className?: string;
}

/**
 * Safely renders plain text interleaved with inline ($...$) and block ($$...$$) LaTeX
 * via KaTeX DOM rendering (no dangerouslySetInnerHTML).
 */
export const MathText = memo(function MathText({ text, className = '' }: MathTextProps) {
  if (!text) return null;
  if (!text.includes('$')) {
    return <span className={className}>{text}</span>;
  }

  const parts: Array<{ type: 'text' | 'inline' | 'display'; value: string }> = [];
  const regex = /\$\$([^$]+)\$\$|\$([^$]+)\$/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null = null;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push({ type: 'text', value: text.slice(lastIndex, match.index) });
    }
    if (match[1] !== undefined) {
      parts.push({ type: 'display', value: match[1].trim() });
    } else if (match[2] !== undefined) {
      parts.push({ type: 'inline', value: match[2].trim() });
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    parts.push({ type: 'text', value: text.slice(lastIndex) });
  }

  return (
    <span className={className}>
      {parts.map((part, idx) =>
        part.type === 'text' ? (
          <span key={idx}>{part.value}</span>
        ) : (
          <MathSegment
            key={idx}
            latex={part.value}
            displayMode={part.type === 'display'}
          />
        )
      )}
    </span>
  );
});
