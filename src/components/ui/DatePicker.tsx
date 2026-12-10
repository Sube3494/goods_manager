"use client";

import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { format, addMonths, subMonths, startOfMonth, endOfMonth, startOfWeek, endOfWeek, isSameMonth, isSameDay, eachDayOfInterval, isToday, startOfDay, endOfDay } from "date-fns";
import { ChevronLeft, ChevronRight, Calendar as CalendarIcon, X } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { createPortal } from "react-dom";

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const parseSafeDate = (value: string | Date | null | undefined, fallback: Date = new Date()): Date => {
  if (!value) return fallback;
  if (value instanceof Date) return isNaN(value.getTime()) ? fallback : value;
  const d = typeof value === "string" ? new Date(value.replace(/-/g, "/")) : new Date(value);
  return isNaN(d.getTime()) ? fallback : d;
};

interface DatePickerProps {
  value: string; // YYYY-MM-DD
  onChange: (value: string) => void;
  mode?: "date" | "month";
  placeholder?: string;
  className?: string;
  showClear?: boolean;
  minDate?: string;
  maxDate?: string;
  isCompact?: boolean;
  triggerClassName?: string;
  secondaryLabel?: string;
}

export function DatePicker({
  value,
  onChange,
  mode = "date",
  placeholder = "选择日期",
  className,
  showClear = true,
  minDate,
  maxDate,
  isCompact,
  triggerClassName,
  secondaryLabel,
}: DatePickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [currentMonth, setCurrentMonth] = useState(() => parseSafeDate(value));
  const containerRef = useRef<HTMLDivElement>(null);
  const pickerRef = useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = useState(false);
  
  const [dropdownPosition, setDropdownPosition] = useState<{
    top: number;
    left: number;
    width: number;
    maxHeight: number;
    showAbove?: boolean;
  }>({ top: 0, left: 0, width: 0, maxHeight: 600 });

  const selectedDate = useMemo(() => {
    if (!value) return null;
    const d = new Date(value.replace(/-/g, "/"));
    return isNaN(d.getTime()) ? null : d;
  }, [value]);

  const parsedMinDate = useMemo(() => {
    if (!minDate) return null;
    const d = new Date(minDate.replace(/-/g, "/"));
    return isNaN(d.getTime()) ? null : startOfDay(d);
  }, [minDate]);

  const parsedMaxDate = useMemo(() => {
    if (!maxDate) return null;
    const d = new Date(maxDate.replace(/-/g, "/"));
    return isNaN(d.getTime()) ? null : endOfDay(d);
  }, [maxDate]);


  useEffect(() => {
    const handle = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(handle);
  }, []);

  const updatePosition = useCallback(() => {
    if (isOpen && containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      const windowHeight = window.innerHeight;
      const windowWidth = window.innerWidth;
      const dropdownHeight = 350;
      const viewportMargin = 16;
      const spaceBelow = windowHeight - rect.bottom - 16;
      const spaceAbove = rect.top - 16;
      const showAbove = spaceBelow < dropdownHeight && spaceAbove > spaceBelow;
      const maxHeight = Math.max(0, showAbove ? spaceAbove : spaceBelow);
      const width = Math.min(Math.max(rect.width, 280), windowWidth - viewportMargin * 2);
      const left = Math.max(viewportMargin, Math.min(rect.left, windowWidth - viewportMargin - width));

      setDropdownPosition({
        top: showAbove ? rect.top - 8 : rect.bottom + 8,
        left,
        width,
        maxHeight,
        showAbove
      });
    }
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      updatePosition();
      window.addEventListener("scroll", updatePosition, true);
      window.addEventListener("resize", updatePosition);
      
      // 记录原始样式并禁止背景滚动
      const originalStyle = window.getComputedStyle(document.body).overflow;
      // 只有在当前没有被锁定的情况下才锁定，避免冲突
      if (originalStyle !== 'hidden') {
        document.body.style.overflow = 'hidden';
      }
      
      const handleClickOutside = (event: MouseEvent) => {
        const target = event.target as Node;
        const isClickInsideTrigger = containerRef.current?.contains(target);
        const isClickInsidePicker = pickerRef.current?.contains(target);
        
        if (!isClickInsideTrigger && !isClickInsidePicker) {
          setIsOpen(false);
        }
      };
      document.addEventListener("mousedown", handleClickOutside);
      return () => {
        window.removeEventListener("scroll", updatePosition, true);
        window.removeEventListener("resize", updatePosition);
        document.removeEventListener("mousedown", handleClickOutside);
        // 恢复原始样式
        if (originalStyle !== 'hidden') {
          document.body.style.overflow = originalStyle;
        }
      };
    }
  }, [isOpen, updatePosition]);

  const nextMonth = () => setCurrentMonth(addMonths(currentMonth, 1));
  const prevMonth = () => setCurrentMonth(subMonths(currentMonth, 1));
  const nextYear = () => setCurrentMonth(addMonths(currentMonth, 12));
  const prevYear = () => setCurrentMonth(subMonths(currentMonth, 12));

  const days = eachDayOfInterval({
    start: startOfWeek(startOfMonth(currentMonth), { weekStartsOn: 1 }),
    end: endOfWeek(endOfMonth(currentMonth), { weekStartsOn: 1 }),
  });

  const handleDateClick = (date: Date) => {
    if (parsedMinDate && date < parsedMinDate) return;
    if (parsedMaxDate && date > parsedMaxDate) return;

    onChange(format(date, mode === "month" ? "yyyy-MM" : "yyyy-MM-dd"));
    setIsOpen(false);
  };

  const monthOptions = useMemo(
    () => Array.from({ length: 12 }, (_, index) => startOfMonth(new Date(currentMonth.getFullYear(), index, 1))),
    [currentMonth]
  );

  const isMonthDisabled = useCallback((date: Date) => {
    const monthStart = startOfMonth(date);
    const monthEnd = endOfMonth(date);
    if (parsedMinDate && monthEnd < parsedMinDate) return true;
    if (parsedMaxDate && monthStart > parsedMaxDate) return true;
    return false;
  }, [parsedMaxDate, parsedMinDate]);

  return (
    <div className={cn("relative w-full", className)} ref={containerRef}>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className={cn(
          "flex w-full h-full items-center justify-between rounded-2xl bg-white dark:bg-white/5 border border-border dark:border-white/10 px-4 text-sm transition-all outline-none ring-offset-background",
          isCompact && "px-2 text-xs",
          isOpen ? "ring-2 ring-primary/20 border-primary/20 shadow-lg" : "hover:bg-muted/50 dark:hover:bg-white/10",
          !selectedDate && "text-muted-foreground",
          triggerClassName
        )}
      >
        <div className="flex items-center justify-center gap-2 min-w-0 flex-1">
            {!isCompact && <CalendarIcon size={14} className={cn("shrink-0", selectedDate ? "text-primary" : "text-muted-foreground")} />}
            <div className={cn("min-w-0", selectedDate && secondaryLabel && "flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5")}>
              <span className={cn("block truncate", selectedDate ? "text-foreground font-medium" : "text-muted-foreground")}>
                {selectedDate ? format(selectedDate, mode === "month" ? "yyyy-MM" : "yyyy-MM-dd") : placeholder}
              </span>
              {selectedDate && secondaryLabel && (
                <span className="whitespace-nowrap text-muted-foreground tabular-nums">{secondaryLabel}</span>
              )}
            </div>
        </div>
        {showClear && selectedDate && (
            <X 
                size={14} 
                className="text-muted-foreground hover:text-foreground transition-colors" 
                onClick={(e) => {
                    e.stopPropagation();
                    onChange("");
                }}
            />
        )}
      </button>

      {mounted && createPortal(
        <AnimatePresence>
          {isOpen && (
          <motion.div
            ref={pickerRef}
            initial={{ opacity: 0, scale: 0.95, y: dropdownPosition.showAbove ? 10 : -10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: dropdownPosition.showAbove ? 10 : -10 }}
            transition={{ duration: 0.15 }}
            style={{
              position: 'fixed',
              top: dropdownPosition.showAbove ? 'auto' : `${dropdownPosition.top}px`,
              bottom: dropdownPosition.showAbove ? `${window.innerHeight - dropdownPosition.top}px` : 'auto',
              left: `${dropdownPosition.left}px`,
              width: `${dropdownPosition.width}px`,
              maxHeight: `${dropdownPosition.maxHeight}px`,
              overflowY: 'auto',
              pointerEvents: 'auto'
            }}
            className="z-1000001 rounded-2xl bg-white/80 dark:bg-zinc-900/75 backdrop-blur-xl p-3.5 border border-black/10 dark:border-white/15 shadow-2xl dark:shadow-[0_25px_50px_-12px_rgba(0,0,0,0.6)]"
          >
            <div className="max-w-[280px] mx-auto">
              <div className="flex items-center justify-between mb-4 px-1">
                <div className="flex items-center gap-1.5 overflow-hidden">
                    <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); prevYear(); }}
                        className="rounded-xl p-1 hover:bg-slate-100 dark:hover:bg-white/8 text-muted-foreground/50 hover:text-foreground transition-all"
                        title="上一年"
                    >
                        <ChevronLeft size={14} strokeWidth={3} />
                    </button>
                    <h4 className="text-sm font-bold text-foreground whitespace-nowrap">
                    {format(currentMonth, mode === "month" ? "yyyy年" : "yyyy年 MM月")}
                    </h4>
                    <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); nextYear(); }}
                        className="rounded-xl p-1 hover:bg-slate-100 dark:hover:bg-white/8 text-muted-foreground/50 hover:text-foreground transition-all"
                        title="下一年"
                    >
                        <ChevronRight size={14} strokeWidth={3} />
                    </button>
                </div>
                {mode === "date" ? (
                  <div className="flex gap-0.5 ml-2">
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); prevMonth(); }}
                      className="rounded-xl p-1.5 hover:bg-slate-100 dark:hover:bg-white/8 text-muted-foreground hover:text-foreground transition-all"
                      title="上一月"
                    >
                      <ChevronLeft size={18} />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); nextMonth(); }}
                      className="rounded-xl p-1.5 hover:bg-slate-100 dark:hover:bg-white/8 text-muted-foreground hover:text-foreground transition-all"
                      title="下一月"
                    >
                      <ChevronRight size={18} />
                    </button>
                  </div>
                ) : null}
              </div>

              {mode === "month" ? (
                <div className="grid grid-cols-3 gap-2 px-1">
                  {monthOptions.map((monthDate) => {
                    const isSelected = selectedDate
                      ? selectedDate.getFullYear() === monthDate.getFullYear() && selectedDate.getMonth() === monthDate.getMonth()
                      : false;
                    const isCurrentMonth = isToday(monthDate);
                    const isDisabled = isMonthDisabled(monthDate);

                    return (
                      <button
                        key={format(monthDate, "yyyy-MM")}
                        type="button"
                        disabled={isDisabled}
                        onClick={() => handleDateClick(monthDate)}
                        className={cn(
                          "h-12 rounded-xl text-xs flex items-center justify-center transition-all duration-200 relative",
                          !isDisabled && "text-foreground hover:bg-primary/10 hover:text-primary",
                          isDisabled && "text-muted-foreground/20 cursor-not-allowed",
                          isSelected && "bg-primary text-primary-foreground font-bold shadow-lg shadow-primary/30 hover:bg-primary hover:text-primary-foreground",
                          isCurrentMonth && !isSelected && "text-primary ring-1 ring-primary/30"
                        )}
                      >
                        {format(monthDate, "M月")}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-7 mb-2 px-1">
                    {["一", "二", "三", "四", "五", "六", "日"].map((day) => (
                      <div key={day} className="text-center text-[10px] font-bold text-muted-foreground py-1">
                        {day}
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-7 gap-1 px-1">
                    {days.map((day, idx) => {
                      const isSelected = selectedDate && isSameDay(day, selectedDate);
                      const isCurrentMonth = isSameMonth(day, currentMonth);
                      const isTodayDate = isToday(day);
                      const isBeforeMin = parsedMinDate ? startOfDay(day) < parsedMinDate : false;
                      const isAfterMax = parsedMaxDate ? startOfDay(day) > parsedMaxDate : false;
                      const isDisabled = isBeforeMin || isAfterMax;

                      return (
                        <button
                          key={idx}
                          type="button"
                          disabled={isDisabled}
                          onClick={() => handleDateClick(day)}
                          className={cn(
                            "aspect-square w-full rounded-xl text-xs flex items-center justify-center transition-all duration-200 relative",
                            !isCurrentMonth && "text-muted-foreground/50",
                            isCurrentMonth && !isDisabled && "text-foreground hover:bg-primary/10 hover:text-primary",
                            isDisabled && "text-muted-foreground/20 cursor-not-allowed",
                            isSelected && "bg-primary text-primary-foreground font-bold shadow-lg shadow-primary/30 hover:bg-primary hover:text-primary-foreground",
                            isTodayDate && !isSelected && "text-primary ring-1 ring-primary/30"
                          )}
                        >
                          {format(day, "d")}
                        </button>
                      );
                    })}
                  </div>
                </>
              )}

              <div className="mt-4 flex items-center justify-between border-t border-border/50 pt-3 px-1">
                  <button 
                      type="button"
                      onClick={(e) => { e.stopPropagation(); handleDateClick(new Date()); }}
                      className="text-[10px] font-bold text-primary hover:underline px-2 py-1"
                  >
                      {mode === "month" ? "本月" : "今天"}
                  </button>
                  <button 
                    type="button"
                    onClick={(e) => { e.stopPropagation(); setIsOpen(false); }}
                    className="text-[10px] font-bold text-muted-foreground hover:text-foreground px-2 py-1"
                  >
                      关闭
                  </button>
              </div>
            </div>
          </motion.div>
          )}
        </AnimatePresence>,
        document.body
      )}
    </div>
  );
}
