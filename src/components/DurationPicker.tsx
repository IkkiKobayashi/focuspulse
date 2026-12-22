import React, { useEffect, useState } from 'react';
import { formatMinutesLabel } from '../utils/time';

const PRESET_MINUTES = [15, 25, 45, 60, 120];
const MAX_MINUTES = 480;

interface DurationPickerProps {
  value: number;
  minMinutes?: number;
  onChange: (minutes: number) => void;
  idPrefix?: string;
}

export const DurationPicker: React.FC<DurationPickerProps> = ({
  value,
  minMinutes = 1,
  onChange,
  idPrefix = 'duration',
}) => {
  const isPreset = PRESET_MINUTES.includes(value);
  const [customOpen, setCustomOpen] = useState(false);
  const [hours, setHours] = useState(Math.floor(value / 60));
  const [mins, setMins] = useState(value % 60);

  useEffect(() => {
    setHours(Math.floor(value / 60));
    setMins(value % 60);
  }, [value]);

  const applyCustom = () => {
    const raw = hours * 60 + mins;
    const clamped = Math.max(minMinutes, Math.min(MAX_MINUTES, raw || minMinutes));
    onChange(clamped);
  };

  return (
    <div className="space-y-2.5">
      <div className="grid grid-cols-3 sm:flex sm:flex-wrap items-center gap-2">
        {PRESET_MINUTES.map((preset) => {
          const active = value === preset && !customOpen;
          return (
            <button
              key={preset}
              type="button"
              onClick={() => {
                setCustomOpen(false);
                onChange(preset);
              }}
              aria-pressed={active}
              className={`min-h-[44px] rounded-full px-3 sm:px-3.5 text-sm font-bold tabular-nums whitespace-nowrap cursor-pointer transition-colors ${
                active
                  ? 'bg-[var(--accent)] text-white shadow-sm'
                  : 'border border-white/85 bg-white/70 text-[var(--ink)] hover:bg-white/95'
              }`}
            >
              {formatMinutesLabel(preset)}
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => setCustomOpen((o) => !o)}
          aria-expanded={customOpen}
          aria-label={
            !isPreset ? `Custom duration: ${formatMinutesLabel(value)}` : 'Custom duration'
          }
          className={`min-h-[44px] rounded-full px-3 sm:px-3.5 text-sm font-bold tabular-nums whitespace-nowrap cursor-pointer transition-colors ${
            customOpen || !isPreset
              ? 'bg-[var(--accent)] text-white shadow-sm'
              : 'border border-white/85 bg-white/70 text-[var(--ink)] hover:bg-white/95'
          }`}
        >
          {!isPreset ? formatMinutesLabel(value) : 'Custom'}
        </button>
      </div>

      {customOpen && (
        <div className="flex flex-wrap items-end gap-2.5 rounded-2xl border border-white/80 bg-white/60 p-3">
          <div>
            <label
              htmlFor={`${idPrefix}-hours`}
              className="block text-xs font-bold text-[var(--muted)] mb-1"
            >
              Hours (0–8)
            </label>
            <input
              id={`${idPrefix}-hours`}
              type="number"
              min={0}
              max={8}
              value={hours}
              onChange={(e) => {
                const h = Math.max(0, Math.min(8, Number(e.target.value) || 0));
                setHours(h);
                if (h === 8) setMins(0);
              }}
              className="w-20 min-h-[44px] rounded-xl border border-white/90 bg-white/90 px-3 text-base sm:text-sm font-bold tabular-nums"
            />
          </div>

          <div>
            <label
              htmlFor={`${idPrefix}-mins`}
              className="block text-xs font-bold text-[var(--muted)] mb-1"
            >
              Minutes
            </label>
            <input
              id={`${idPrefix}-mins`}
              type="number"
              min={0}
              max={hours === 8 ? 0 : 59}
              value={mins}
              onChange={(e) => {
                const cap = hours === 8 ? 0 : 59;
                setMins(Math.max(0, Math.min(cap, Number(e.target.value) || 0)));
              }}
              className="w-20 min-h-[44px] rounded-xl border border-white/90 bg-white/90 px-3 text-base sm:text-sm font-bold tabular-nums"
            />
          </div>

          <button
            type="button"
            onClick={applyCustom}
            className="pill-btn pill-btn-primary min-h-[44px] px-5 text-sm"
          >
            Apply
          </button>
        </div>
      )}
    </div>
  );
};
