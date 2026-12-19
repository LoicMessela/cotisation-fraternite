'use client';

import Link from 'next/link';
import React, { useEffect } from 'react';
import { Lock, X } from 'lucide-react';

export function Card({
  children,
  className = '',
  onClick,
}: {
  children: React.ReactNode;
  className?: string;
  onClick?: () => void;
}) {
  if (onClick) {
    return (
      <div
        role="button"
        tabIndex={0}
        onClick={onClick}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onClick();
          }
        }}
        className={`rounded-[16px] bg-[#FFFFFF] p-4 border border-[rgba(26,25,22,0.09)] shadow-[0_1px_4px_rgba(26,25,22,0.04)] cursor-pointer transition-opacity active:opacity-85 ${className}`}
      >
        {children}
      </div>
    );
  }
  return (
    <div
      className={`rounded-[16px] bg-[#FFFFFF] p-4 border border-[rgba(26,25,22,0.09)] shadow-[0_1px_4px_rgba(26,25,22,0.04)] ${className}`}
    >
      {children}
    </div>
  );
}

export function SectionHeader({
  title,
  right,
  className = '',
}: {
  title: string;
  right?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`flex items-center justify-between gap-2 mt-4 mb-2 ${className}`}>
      <h2 className="text-[15px] leading-[21px] font-semibold text-[#1A1916] m-0">
        {title}
      </h2>
      {right}
    </div>
  );
}

export type StatusTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

export function StatusPill({
  label,
  tone = 'neutral',
  className = '',
}: {
  label: string;
  tone?: StatusTone;
  className?: string;
}) {
  const toneClasses: Record<StatusTone, string> = {
    success: 'bg-[#EDF5F0] text-[#166534]',
    warning: 'bg-[#FEF6E7] text-[#9A5B13]',
    danger: 'bg-[#FDF2F2] text-[#991B1B]',
    info: 'bg-[#EFF6FF] text-[#1E40AF]',
    neutral: 'bg-[#EFECE5] text-[#57534E]',
  };

  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-1 text-[12px] leading-[16px] font-semibold whitespace-nowrap ${toneClasses[tone]} ${className}`}
    >
      {label}
    </span>
  );
}

export function PrimaryButton({
  label,
  onClick,
  icon,
  disabled,
  type = 'button',
  className = '',
  href,
}: {
  label: string;
  onClick?: () => void;
  icon?: React.ReactNode;
  disabled?: boolean;
  type?: 'button' | 'submit' | 'reset';
  className?: string;
  href?: string;
}) {
  const classes = `inline-flex items-center justify-center gap-2 min-h-[48px] px-4 py-3 rounded-[10px] bg-[#14532D] hover:bg-[#0F3F22] active:opacity-85 text-white text-[15px] leading-[20px] font-semibold transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${className}`;

  if (href && !disabled) {
    return (
      <Link href={href} className={classes}>
        {icon}
        <span>{label}</span>
      </Link>
    );
  }

  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={classes}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}

export function SecondaryButton({
  label,
  onClick,
  icon,
  danger,
  disabled,
  type = 'button',
  className = '',
  href,
}: {
  label: string;
  onClick?: () => void;
  icon?: React.ReactNode;
  danger?: boolean;
  disabled?: boolean;
  type?: 'button' | 'submit' | 'reset';
  className?: string;
  href?: string;
}) {
  const toneClass = danger
    ? 'bg-[#FDF2F2] border-[#F8D7DA] text-[#991B1B] hover:bg-[#FCE6E6]'
    : 'bg-[#EDF5F0] border-[#D5E8DC] text-[#14532D] hover:bg-[#E2EFE7]';

  const classes = `inline-flex items-center justify-center gap-2 min-h-[44px] px-3.5 py-2.5 rounded-[10px] border text-[14px] leading-[20px] font-semibold transition-colors cursor-pointer active:opacity-85 disabled:opacity-45 disabled:cursor-not-allowed ${toneClass} ${className}`;

  if (href && !disabled) {
    return (
      <Link href={href} className={classes}>
        {icon}
        <span>{label}</span>
      </Link>
    );
  }

  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={classes}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}

export function InputField({
  label,
  value,
  onChange,
  onValueChange,
  placeholder,
  type = 'text',
  multiline = false,
  rows = 3,
  disabled = false,
  inputMode,
  min,
  max,
  step,
  autoComplete,
  name,
  id,
  className = '',
}: {
  label: string;
  value: string;
  onChange?: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => void;
  onValueChange?: (value: string) => void;
  placeholder?: string;
  type?: string;
  multiline?: boolean;
  rows?: number;
  disabled?: boolean;
  inputMode?: React.HTMLAttributes<HTMLInputElement>['inputMode'];
  min?: string | number;
  max?: string | number;
  step?: string | number;
  autoComplete?: string;
  name?: string;
  id?: string;
  className?: string;
}) {
  const sharedClass =
    'w-full min-h-[44px] rounded-[10px] bg-[#F7F5F0] border border-[rgba(26,25,22,0.14)] px-3 py-2.5 text-[15px] leading-[20px] font-normal text-[#1A1916] placeholder:text-[#857F76] focus:outline-none focus:border-[#14532D] disabled:opacity-55';

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => {
    onChange?.(e);
    onValueChange?.(e.target.value);
  };

  return (
    <label className={`block mb-3 ${className}`}>
      <span className="block text-[13px] leading-[18px] font-medium text-[#57534E] mb-1.5">
        {label}
      </span>
      {multiline ? (
        <textarea
          id={id}
          name={name}
          value={value}
          onChange={handleChange}
          placeholder={placeholder}
          rows={rows}
          disabled={disabled}
          className={`${sharedClass} resize-y`}
        />
      ) : (
        <input
          id={id}
          name={name}
          type={type}
          value={value}
          onChange={handleChange}
          placeholder={placeholder}
          disabled={disabled}
          inputMode={inputMode}
          min={min}
          max={max}
          step={step}
          autoComplete={autoComplete}
          className={sharedClass}
        />
      )}
    </label>
  );
}

export function ReadOnlyBanner({
  text,
  className = '',
}: {
  text: string;
  className?: string;
}) {
  return (
    <div
      className={`flex items-center gap-2.5 rounded-[12px] bg-[#EFF6FF] border border-[rgba(30,64,175,0.14)] px-3.5 py-2.5 mb-3 ${className}`}
    >
      <Lock className="w-4 h-4 text-[#1E40AF] shrink-0" />
      <p className="text-[13px] leading-[18px] font-medium text-[#1E40AF] m-0">
        {text}
      </p>
    </div>
  );
}

export function EmptyState({
  icon,
  message,
  className = '',
}: {
  icon: React.ReactNode;
  message: string;
  className?: string;
}) {
  return (
    <div className={`flex flex-col items-center justify-center text-center py-6 px-4 gap-2.5 ${className}`}>
      <div className="text-[#857F76]">{icon}</div>
      <p className="text-[14px] leading-[20px] font-normal text-[#57534E] m-0 max-w-sm">
        {message}
      </p>
    </div>
  );
}

export function ProgressBar({
  ratio,
  height = 6,
  className = '',
}: {
  ratio: number;
  height?: number;
  className?: string;
}) {
  const clamped = Number.isFinite(ratio) ? Math.min(1, Math.max(0, ratio)) : 0;
  return (
    <div
      className={`w-full overflow-hidden rounded-full bg-[#EFECE5] ${className}`}
      style={{ height }}
    >
      <div
        className="h-full rounded-full bg-[#14532D] transition-all duration-300"
        style={{ width: `${clamped * 100}%` }}
      />
    </div>
  );
}

export function LedgerRow({
  label,
  value,
  sublabel,
  valueColor,
  onClick,
  href,
  showDivider = true,
  className = '',
}: {
  label: string;
  value: string;
  sublabel?: string;
  valueColor?: string;
  onClick?: () => void;
  href?: string;
  showDivider?: boolean;
  className?: string;
}) {
  const dividerClass = showDivider
    ? 'border-b border-[rgba(26,25,22,0.09)]'
    : '';
  const inner = (
    <div
      className={`flex items-center justify-between gap-3 min-h-[44px] py-2.5 ${dividerClass} ${className}`}
    >
      <div className="min-w-0 flex-1">
        <p className="text-[14px] leading-[20px] font-medium text-[#1A1916] truncate m-0">
          {label}
        </p>
        {sublabel ? (
          <p className="text-[12px] leading-[17px] font-normal text-[#857F76] truncate m-0">
            {sublabel}
          </p>
        ) : null}
      </div>
      <span
        className="text-[14px] leading-[20px] font-semibold tabular-nums whitespace-nowrap shrink-0"
        style={{ color: valueColor ?? '#1A1916' }}
      >
        {value}
      </span>
    </div>
  );

  if (href) {
    return (
      <Link href={href} className="block hover:opacity-80 transition-opacity">
        {inner}
      </Link>
    );
  }

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="block w-full text-left hover:opacity-80 transition-opacity cursor-pointer bg-transparent border-0 p-0"
      >
        {inner}
      </button>
    );
  }

  return inner;
}

export function ModalSheet({
  open,
  onClose,
  title,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-[rgba(26,25,22,0.42)] p-0 md:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className="w-full md:max-w-lg max-h-[88dvh] flex flex-col rounded-t-[20px] md:rounded-[16px] bg-[#FFFFFF] border border-[rgba(26,25,22,0.09)] shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-[rgba(26,25,22,0.09)] shrink-0">
          <h3 className="text-[17px] leading-[22px] font-semibold text-[#1A1916] m-0 truncate">
            {title}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-11 h-11 flex items-center justify-center rounded-[10px] text-[#57534E] hover:bg-[#F7F5F0] cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="overflow-y-auto px-4 py-4 flex-1">{children}</div>

        {footer ? (
          <div className="px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] border-t border-[rgba(26,25,22,0.09)] bg-[#FFFFFF] shrink-0">
            {footer}
          </div>
        ) : (
          <div className="pb-[env(safe-area-inset-bottom)] shrink-0" />
        )}
      </div>
    </div>
  );
}
