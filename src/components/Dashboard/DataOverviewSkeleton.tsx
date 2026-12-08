/**
 * 仪表盘概览全场景微光骨架屏 (Zero Layout Shift)
 * 尺寸与 DataOverview 各卡片 1:1 像素级对齐
 */
export function DataOverviewSkeleton() {
  return (
    <div className="space-y-5 sm:space-y-8 animate-pulse">
      {/* 1. 经营概况与平台利润（上下全宽） */}
      <div className="space-y-4 sm:space-y-5">
        {/* 经营概况全宽紧凑骨架 */}
        <section className="rounded-[28px] border border-black/8 bg-white/75 p-4.5 shadow-xs backdrop-blur-md dark:border-white/10 dark:bg-white/4 sm:p-5 lg:p-6">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="h-5 w-5 rounded-md bg-black/6 dark:bg-white/8" />
              <div className="h-4 w-16 rounded-md bg-black/6 dark:bg-white/8" />
              <div className="h-4 w-20 rounded-full bg-black/5 dark:bg-white/6" />
            </div>
            <div className="h-6 w-20 rounded-full bg-black/6 dark:bg-white/8" />
          </div>

          <div className="mt-3 grid gap-3 lg:grid-cols-[minmax(250px,0.78fr)_minmax(0,1.22fr)] lg:items-center lg:gap-5">
            <div className="space-y-2">
              <div className="h-10 w-48 rounded-xl bg-black/8 sm:h-12 sm:w-64 dark:bg-white/10" />
              <div className="h-4 w-36 rounded-md bg-black/5 dark:bg-white/6" />
            </div>
            <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-black/5 bg-black/[0.02] p-2.5 dark:border-white/6 dark:bg-white/[0.025] sm:gap-3 sm:p-3.5">
              {[1, 2, 3].map((i) => (
                <div key={i} className="min-w-0 space-y-2">
                  <div className="h-3 w-12 rounded-md bg-black/6 sm:w-16 dark:bg-white/8" />
                  <div className="h-5 w-20 rounded-lg bg-black/8 sm:h-6 sm:w-28 dark:bg-white/10" />
                  <div className="h-2.5 w-14 rounded-md bg-black/4 sm:w-20 dark:bg-white/6" />
                </div>
              ))}
            </div>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-1.5 sm:mt-3.5 sm:grid-cols-4 sm:gap-2.5">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="space-y-2 rounded-2xl border border-black/6 bg-white/70 p-2.5 dark:border-white/8 dark:bg-white/4">
                <div className="h-3 w-12 rounded-md bg-black/6 dark:bg-white/8" />
                <div className="h-5 w-16 rounded-lg bg-black/8 sm:w-20 dark:bg-white/10" />
                <div className="h-2.5 w-14 rounded-md bg-black/4 dark:bg-white/6" />
              </div>
            ))}
          </div>
        </section>

        {/* 平台利润与结构全宽骨架（PC 列表 / 移动端卡片） */}
        <section className="rounded-[28px] border border-black/8 bg-white/75 p-4.5 shadow-xs backdrop-blur-md dark:border-white/10 dark:bg-white/4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="h-5 w-5 rounded-md bg-black/6 dark:bg-white/8" />
              <div className="h-3.5 w-16 rounded-md bg-black/6 dark:bg-white/8" />
              <div className="hidden h-4 w-16 rounded-full bg-black/5 sm:block dark:bg-white/6" />
            </div>
            <div className="flex items-center gap-2">
              <div className="h-6 w-32 rounded-full bg-black/6 sm:w-36 dark:bg-white/8" />
              <div className="hidden h-6 w-20 rounded-full bg-black/5 md:block dark:bg-white/6" />
            </div>
          </div>

          <div className="mt-3 space-y-2 rounded-2xl border border-black/6 bg-white/60 p-3 dark:border-white/8 dark:bg-white/[0.02]">
            <div className="flex justify-between">
              <div className="h-3 w-24 rounded bg-black/6 dark:bg-white/8" />
              <div className="h-3 w-28 rounded bg-black/5 dark:bg-white/6" />
            </div>
            <div className="h-2.5 w-full rounded-full bg-black/6 dark:bg-white/8" />
            <div className="hidden h-3 w-2/3 rounded bg-black/4 sm:block dark:bg-white/5" />
          </div>

          {/* 移动端卡片骨架（PC 端明细表格默认折叠，避免首屏加载后高度跳动） */}
          <div className="-mx-1 mt-3 flex gap-2.5 overflow-x-auto px-1 pb-1.5 sm:mx-0 sm:grid sm:grid-cols-2 sm:gap-3 sm:px-0 sm:pb-0 md:hidden">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div
                key={i}
                className="flex h-[136px] w-[176px] shrink-0 flex-col justify-between rounded-2xl border border-black/8 bg-white/80 p-3.5 dark:border-white/8 dark:bg-white/[0.03] sm:w-auto"
              >
                <div className="flex items-center justify-between">
                  <div className="h-3.5 w-16 rounded bg-black/7 dark:bg-white/9" />
                  <div className="h-4 w-9 rounded bg-black/5 dark:bg-white/6" />
                </div>
                <div className="space-y-1.5">
                  <div className="h-6 w-24 rounded-lg bg-black/9 dark:bg-white/12" />
                  <div className="h-2.5 w-20 rounded bg-black/5 dark:bg-white/6" />
                  <div className="h-1 w-full rounded-full bg-black/6 dark:bg-white/8" />
                </div>
                <div className="flex items-center justify-between">
                  <div className="h-2.5 w-12 rounded bg-black/5 dark:bg-white/6" />
                  <div className="h-3.5 w-10 rounded bg-black/6 dark:bg-white/8" />
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* 2. 净利润日历（热力图）骨架 */}
      <section aria-hidden="true" className="rounded-[28px] border border-black/8 bg-white/75 p-4 shadow-xs backdrop-blur-sm dark:border-white/10 dark:bg-white/4 sm:p-5">
        <div className="mb-4 flex items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="h-5 w-28 rounded-lg bg-black/8 dark:bg-white/10" />
            <div className="h-3 w-44 rounded-md bg-black/5 dark:bg-white/6" />
          </div>
          <div className="flex items-center gap-2">
            <div className="h-9 w-28 rounded-full bg-black/6 dark:bg-white/8" />
            <div className="h-9 w-24 rounded-full bg-black/6 dark:bg-white/8" />
          </div>
        </div>
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="h-5 w-72 max-w-full rounded-md bg-black/6 dark:bg-white/8" />
            <div className="h-7 w-32 rounded-full bg-black/5 dark:bg-white/6" />
          </div>
          <div className="rounded-2xl border border-black/6 bg-black/[0.02] p-3.5 dark:border-white/8 dark:bg-white/[0.02] sm:p-4">
            <div className="mb-2 h-3 w-full rounded bg-black/[0.03] dark:bg-white/[0.04]" />
            <div className="h-28 w-full rounded-lg bg-black/[0.04] dark:bg-white/[0.05] sm:h-32" />
            <div className="mt-3 flex items-center justify-between pt-2">
              <div className="h-2.5 w-32 rounded bg-black/4 dark:bg-white/5" />
              <div className="h-3 w-36 rounded bg-black/5 dark:bg-white/6" />
            </div>
          </div>
          <div className="h-10 w-full rounded-2xl border border-black/6 bg-white/60 dark:border-white/8 dark:bg-white/[0.025] md:hidden" />
          <div className="hidden gap-4 rounded-2xl border border-black/6 bg-white/60 p-4 dark:border-white/8 dark:bg-white/[0.025] md:grid lg:grid-cols-3">
            {[1, 2, 3].map((col) => (
              <div key={col} className="space-y-2">
                <div className="h-3.5 w-24 rounded bg-black/6 dark:bg-white/8" />
                <div className="h-7 w-32 rounded-lg bg-black/8 dark:bg-white/10" />
                <div className="h-3 w-4/5 rounded bg-black/4 dark:bg-white/5" />
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 3. 盈亏与单量合并趋势全宽图表骨架 */}
      <section className="rounded-[28px] border border-black/8 bg-white/75 p-4 shadow-xs backdrop-blur-sm dark:border-white/10 dark:bg-white/4 sm:p-5">
        <div className="mb-3.5 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1.5">
            <div className="h-5 w-32 rounded-lg bg-black/8 dark:bg-white/10" />
            <div className="h-3 w-44 rounded-md bg-black/5 dark:bg-white/6" />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="h-9 w-26 rounded-full bg-black/6 dark:bg-white/8" />
            <div className="h-9 w-24 rounded-full bg-black/6 dark:bg-white/8" />
            <div className="h-9 w-34 rounded-full bg-black/6 dark:bg-white/8" />
          </div>
        </div>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-black/[0.045] pb-2.5 dark:border-white/[0.05]">
          <div className="h-4 w-56 rounded-md bg-black/6 dark:bg-white/8" />
          <div className="h-4 w-44 rounded-md bg-black/5 dark:bg-white/6" />
        </div>
        <div className="flex h-72 w-full items-end gap-2 rounded-2xl border border-black/4 bg-black/[0.02] p-4 dark:border-white/6 dark:bg-white/[0.015] sm:h-84">
          {[35, 58, 28, 72, 48, 86, 42, 66, 78, 54, 68, 46, 62, 82, 50, 74].map((h, idx) => (
            <div
              key={idx}
              style={{ height: `${h}%` }}
              className="flex-1 rounded-t-md bg-black/4 dark:bg-white/5"
            />
          ))}
        </div>
      </section>
    </div>
  );
}
