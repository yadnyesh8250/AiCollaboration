import React from "react";

export default function FormField({
  label,
  name,
  type = "text",
  placeholder,
  disabled = false,
  error,
  register,
  className = "",
  inputClassName = "",
  icon,
  plClass = "pl-9",
  iconClass = "left-3",
  ...props
}) {
  return (
    <div className={`space-y-1.5 ${className}`}>
      {label && (
        <label className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest block select-none">
          {label}
        </label>
      )}
      <div className="relative">
        {icon && (
          <div className={`absolute inset-y-0 ${iconClass} flex items-center pointer-events-none text-zinc-400`}>
            {icon}
          </div>
        )}
        <input
          type={type}
          placeholder={placeholder}
          disabled={disabled}
          className={`h-9 w-full rounded-lg border text-xs text-zinc-900 placeholder:text-zinc-400 transition-all duration-200 outline-none disabled:bg-zinc-50 disabled:text-zinc-400 ${icon ? `${plClass} pr-3` : "px-3"
            } ${error
              ? "border-red-300 bg-red-50/50 text-red-700 focus:border-red-400 focus:ring-1 focus:ring-red-200"
              : "border-zinc-200 bg-white focus:border-primary/40 focus:ring-2 focus:ring-primary/15 shadow-sm"
            } ${inputClassName}`}
          {...props}
          {...(register ? register(name) : {})}
        />
      </div>
      {error && (
        <p className="text-[10px] font-semibold text-red-500 transition-all duration-150 animate-in fade-in slide-in-from-top-1">
          {error.message}
        </p>
      )}
    </div>
  );
}
