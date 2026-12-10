import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { CircleAlert } from "lucide-react";

const MATCHING_NOTICE = "首次匹配并绑定平台商品后，同一店铺再收到该商品的订单时，无需手动选择。";
const WORKFLOW_NOTICES = [MATCHING_NOTICE, "自动出库请使用系统的采购流程。"];

export function OrderMatchingNotice() {
  return (
    <div className="flex min-w-0 items-start gap-2.5 rounded-xl border border-amber-600/30 bg-amber-50 px-3 py-2.5 text-yellow-800 dark:border-amber-400/35 dark:bg-amber-500/15 dark:text-yellow-300">
      <CircleAlert size={16} className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-300" aria-hidden="true" />
      <p className="min-w-0 text-xs font-semibold leading-relaxed">{MATCHING_NOTICE}</p>
    </div>
  );
}

export function OrderWorkflowNotices() {
  const [index, setIndex] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [keyboardFocused, setKeyboardFocused] = useState(false);
  const reduceMotion = useReducedMotion();
  const notice = WORKFLOW_NOTICES[index];

  useEffect(() => {
    if (hovered || keyboardFocused || reduceMotion) return;
    const timer = window.setTimeout(() => {
      setIndex((current) => (current + 1) % WORKFLOW_NOTICES.length);
    }, 4000);
    return () => window.clearTimeout(timer);
  }, [index, hovered, keyboardFocused, reduceMotion]);

  return (
    <button
      type="button"
      className="flex min-w-0 flex-1 items-start gap-2.5 rounded-lg py-0.5 text-left text-xs font-semibold leading-5 text-yellow-800 focus-visible:outline-2 focus-visible:outline-amber-500 dark:text-yellow-300 sm:px-2"
      aria-label={`${notice} 点击查看下一条提示`}
      onClick={() => setIndex((current) => (current + 1) % WORKFLOW_NOTICES.length)}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={(event) => setKeyboardFocused(event.currentTarget.matches(":focus-visible"))}
      onBlur={() => setKeyboardFocused(false)}
    >
      <CircleAlert size={16} className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-300" aria-hidden="true" />
      <span className="relative min-w-0 flex-1 overflow-hidden">
        <span className="invisible block" aria-hidden="true">{MATCHING_NOTICE}</span>
        <AnimatePresence initial={false} mode="wait">
          <motion.span
            key={index}
            className="absolute inset-x-0 top-0 block"
            initial={{ opacity: 0, y: reduceMotion ? 0 : 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: reduceMotion ? 0 : -12 }}
            transition={{ duration: reduceMotion ? 0 : 0.2 }}
          >
            {notice}
          </motion.span>
        </AnimatePresence>
      </span>
    </button>
  );
}
