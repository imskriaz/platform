'use client';

import { type ClipboardEvent, type KeyboardEvent, useEffect, useRef } from 'react';

const CODE_LENGTH = 6;

export function OtpCodeInput({ value, disabled = false, autoFocus = false, errorMessageId, onChange }: {
  value: string;
  disabled?: boolean;
  autoFocus?: boolean;
  errorMessageId?: string;
  onChange: (value: string) => void;
}) {
  const inputs = useRef<Array<HTMLInputElement | null>>([]);
  const digits = normalizeCode(value).padEnd(CODE_LENGTH, ' ').slice(0, CODE_LENGTH).split('');

  useEffect(() => {
    if (autoFocus) inputs.current[0]?.focus();
  }, [autoFocus]);

  function updateDigit(index: number, digit: string) {
    const nextDigits = [...digits];
    nextDigits[index] = digit;
    onChange(nextDigits.join('').replaceAll(' ', ''));
    if (digit && index < CODE_LENGTH - 1) inputs.current[index + 1]?.focus();
  }

  function handleDigitChange(index: number, input: string) {
    const normalized = normalizeCode(input);
    if (normalized.length > 1) {
      onChange(normalized);
      inputs.current[Math.min(normalized.length, CODE_LENGTH) - 1]?.focus();
      return;
    }
    updateDigit(index, normalized);
  }

  function handleKeyDown(index: number, event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Backspace' && !digits[index] && index > 0) {
      inputs.current[index - 1]?.focus();
      return;
    }
    if (event.key === 'ArrowLeft' && index > 0) {
      event.preventDefault();
      inputs.current[index - 1]?.focus();
    }
    if (event.key === 'ArrowRight' && index < CODE_LENGTH - 1) {
      event.preventDefault();
      inputs.current[index + 1]?.focus();
    }
  }

  function handlePaste(event: ClipboardEvent<HTMLInputElement>) {
    const pastedCode = normalizeCode(event.clipboardData.getData('text')).slice(0, CODE_LENGTH);
    if (!pastedCode) return;
    event.preventDefault();
    onChange(pastedCode);
    inputs.current[Math.min(pastedCode.length, CODE_LENGTH) - 1]?.focus();
  }

  return (
    <fieldset aria-describedby={errorMessageId} aria-invalid={Boolean(errorMessageId)}>
      <legend className="mb-3 text-sm font-semibold text-slate-800">Six-digit code</legend>
      <div className="grid grid-cols-6 gap-2 sm:gap-3">
        {digits.map((digit, index) => (
          <input
            key={index}
            ref={(element) => { inputs.current[index] = element; }}
            aria-label={`Digit ${index + 1} of ${CODE_LENGTH}`}
            autoComplete={index === 0 && !value ? 'one-time-code' : 'off'}
            className="h-12 min-w-0 rounded-lg border border-slate-300 bg-white text-center text-xl font-semibold text-slate-950 caret-[var(--teal-600)] transition-colors focus:border-[var(--teal-600)] focus:outline-none focus:ring-2 focus:ring-teal-600/20 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:opacity-60 sm:h-14"
            disabled={disabled}
            inputMode="numeric"
            maxLength={1}
            pattern="[0-9]"
            type="text"
            value={digit.trim()}
            onChange={(event) => handleDigitChange(index, event.target.value)}
            onKeyDown={(event) => handleKeyDown(index, event)}
            onPaste={handlePaste}
          />
        ))}
      </div>
    </fieldset>
  );
}

function normalizeCode(value: string): string {
  return value.replace(/\D/gu, '').slice(0, CODE_LENGTH);
}
