"use client";

import { useState, useCallback, useTransition } from "react";
import { Check, Save, RotateCcw, Image as ImageIcon } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { cn } from "@/lib/utils";

export interface QuickEditItem {
  id: string;
  name: string;
  sku?: string | null;
  costPrice?: number | null;
  image?: string | null;
  categoryName?: string | null;
  shopName?: string | null;
}

interface QuickEditTableProps {
  items: QuickEditItem[];
  onSaveItem?: (id: string, updates: { sku: string; costPrice: number }) => Promise<boolean>;
  onBatchSave?: (updates: Array<{ id: string; sku: string; costPrice: number }>) => Promise<boolean>;
  isLoading?: boolean;
}

export function QuickEditTable({
  items,
  onSaveItem,
  onBatchSave,
  isLoading = false,
}: QuickEditTableProps) {
  const { showToast } = useToast();
  const [isPending, startTransition] = useTransition();

  const [drafts, setDrafts] = useState<Record<string, { sku: string; costPrice: string }>>({});
  const [savingIds, setSavingIds] = useState<Record<string, boolean>>({});

  const getInitialValues = useCallback((item: QuickEditItem) => {
    return {
      sku: item.sku || "",
      costPrice: item.costPrice !== undefined && item.costPrice !== null ? String(item.costPrice) : "0",
    };
  }, []);

  const handleFieldChange = (id: string, field: "sku" | "costPrice", value: string, originalItem: QuickEditItem) => {
    setDrafts((prev) => {
      const currentDraft = prev[id] || getInitialValues(originalItem);
      const updatedDraft = { ...currentDraft, [field]: value };

      const orig = getInitialValues(originalItem);
      if (updatedDraft.sku === orig.sku && updatedDraft.costPrice === orig.costPrice) {
        const next = { ...prev };
        delete next[id];
        return next;
      }

      return {
        ...prev,
        [id]: updatedDraft,
      };
    });
  };

  const isChanged = (item: QuickEditItem) => Boolean(drafts[item.id]);

  const handleResetRow = (item: QuickEditItem) => {
    setDrafts((prev) => {
      const next = { ...prev };
      delete next[item.id];
      return next;
    });
  };

  const handleSaveRow = async (item: QuickEditItem) => {
    const draft = drafts[item.id];
    if (!draft || !onSaveItem) return;

    setSavingIds((prev) => ({ ...prev, [item.id]: true }));
    try {
      const numPrice = parseFloat(draft.costPrice) || 0;
      const success = await onSaveItem(item.id, {
        sku: draft.sku.trim(),
        costPrice: numPrice,
      });

      if (success) {
        setDrafts((prev) => {
          const next = { ...prev };
          delete next[item.id];
          return next;
        });
        showToast("已保存修改", "success");
      }
    } catch {
      showToast("保存失败，请重试", "error");
    } finally {
      setSavingIds((prev) => ({ ...prev, [item.id]: false }));
    }
  };

  const handleSaveAll = async () => {
    const changedIds = Object.keys(drafts);
    if (changedIds.length === 0 || !onBatchSave) return;

    const updatesPayload = changedIds.map((id) => {
      const draft = drafts[id];
      return {
        id,
        sku: draft.sku.trim(),
        costPrice: parseFloat(draft.costPrice) || 0,
      };
    });

    startTransition(async () => {
      try {
        const success = await onBatchSave(updatesPayload);
        if (success) {
          setDrafts({});
          showToast(`成功批量保存 ${updatesPayload.length} 项修改`, "success");
        }
      } catch {
        showToast("批量保存失败", "error");
      }
    });
  };

  const changedCount = Object.keys(drafts).length;

  return (
    <div className="space-y-4">
      {/* 顶部批量保存浮条（极净实底无模糊） */}
      {changedCount > 0 ? (
        <div className="sticky top-16 z-30 flex flex-wrap items-center justify-between gap-2.5 rounded-[22px] border border-amber-500/30 bg-white px-4 py-3 shadow-md dark:bg-[#151c2b] sm:px-5">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-amber-500" />
            <span className="text-xs font-bold text-foreground sm:text-sm">
              有 <strong className="font-mono text-base tabular-nums text-amber-600 dark:text-amber-400">{changedCount}</strong> 项未保存修改
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setDrafts({})}
              disabled={isPending}
              className="inline-flex h-9 cursor-pointer items-center rounded-full border border-black/10 px-3.5 text-xs font-semibold text-muted-foreground transition-colors hover:bg-black/[0.04] hover:text-foreground disabled:opacity-50 dark:border-white/12 dark:hover:bg-white/[0.06]"
            >
              放弃全改
            </button>
            <button
              type="button"
              onClick={() => {
                void handleSaveAll();
              }}
              disabled={isPending}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full bg-foreground px-4 text-xs font-bold text-background transition-opacity hover:opacity-90 disabled:opacity-50 dark:bg-white dark:text-black"
            >
              <Save size={13.5} />
              <span>{isPending ? "保存中..." : "保存全部修改"}</span>
            </button>
          </div>
        </div>
      ) : null}

      {/* 移动端卡片编辑列表 */}
      <div className="space-y-3 md:hidden">
        {items.map((item, idx) => {
          const orig = getInitialValues(item);
          const currentDraft = drafts[item.id] || orig;
          const rowChanged = isChanged(item);
          const isRowSaving = savingIds[item.id];

          return (
            <div
              key={item.id}
              className={cn(
                "space-y-3 rounded-[22px] border bg-white p-3.5 shadow-xs transition-colors dark:bg-[#111622]",
                rowChanged
                  ? "border-amber-500/45 bg-amber-500/[0.03] dark:bg-amber-500/[0.07]"
                  : "border-black/8 dark:border-white/10"
              )}
            >
              <div className="flex items-center gap-2.5">
                <span className="w-5 shrink-0 text-center font-mono text-xs font-bold tabular-nums text-muted-foreground">
                  {idx + 1}
                </span>
                <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-black/8 bg-black/[0.025] dark:border-white/10 dark:bg-white/[0.04]">
                  {item.image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={item.image} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <ImageIcon size={15} className="text-muted-foreground/40" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-bold text-foreground">{item.name}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    {item.categoryName ? (
                      <span className="rounded-full border border-teal-500/20 bg-teal-500/10 px-2 py-0.5 text-[10px] font-semibold text-teal-700 dark:text-teal-300">
                        {item.categoryName}
                      </span>
                    ) : null}
                    {item.shopName ? (
                      <span className="rounded-full border border-sky-500/20 bg-sky-500/10 px-2 py-0.5 text-[10px] font-semibold text-sky-700 dark:text-sky-300">
                        {item.shopName}
                      </span>
                    ) : null}
                  </div>
                </div>
                {rowChanged ? (
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleResetRow(item)}
                      disabled={isRowSaving}
                      className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-black/10 text-muted-foreground transition-colors hover:bg-black/[0.05] hover:text-foreground dark:border-white/12 dark:hover:bg-white/[0.08]"
                      title="撤销"
                    >
                      <RotateCcw size={13.5} />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void handleSaveRow(item);
                      }}
                      disabled={isRowSaving}
                      className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-full bg-emerald-600 px-3 text-xs font-bold text-white transition-opacity hover:opacity-90"
                    >
                      <Check size={13} strokeWidth={2.8} />
                      <span>保存</span>
                    </button>
                  </div>
                ) : (
                  <span className="shrink-0 text-[11px] text-muted-foreground/45">未变动</span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2.5 border-t border-black/[0.06] pt-2.5 dark:border-white/[0.07]">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-muted-foreground">
                    货品编码 (SKU)
                  </label>
                  <input
                    type="text"
                    value={currentDraft.sku}
                    onChange={(e) => handleFieldChange(item.id, "sku", e.target.value, item)}
                    placeholder="暂无编号"
                    className={cn(
                      "h-9 w-full rounded-full border px-3 font-mono text-xs outline-none transition-colors placeholder:text-muted-foreground/45",
                      currentDraft.sku !== orig.sku
                        ? "border-amber-500/60 bg-amber-500/10 font-bold text-amber-700 dark:text-amber-300"
                        : "border-black/10 bg-black/[0.02] text-foreground focus:border-foreground/30 focus:bg-white dark:border-white/10 dark:bg-white/[0.04] dark:focus:bg-[#0e131e]"
                    )}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-muted-foreground">
                    进货单价（元）
                  </label>
                  <div className="relative flex items-center">
                    <span className="pointer-events-none absolute left-3 font-mono text-xs font-semibold text-muted-foreground">¥</span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={currentDraft.costPrice}
                      onChange={(e) => handleFieldChange(item.id, "costPrice", e.target.value, item)}
                      className={cn(
                        "h-9 w-full rounded-full border pl-7 pr-3 font-mono text-xs tabular-nums outline-none transition-colors",
                        currentDraft.costPrice !== orig.costPrice
                          ? "border-amber-500/60 bg-amber-500/10 font-bold text-amber-700 dark:text-amber-300"
                          : "border-black/10 bg-black/[0.02] text-foreground focus:border-foreground/30 focus:bg-white dark:border-white/10 dark:bg-white/[0.04] dark:focus:bg-[#0e131e]"
                      )}
                    />
                  </div>
                </div>
              </div>
            </div>
          );
        })}

        {items.length === 0 && !isLoading ? (
          <div className="rounded-[24px] border border-black/8 bg-white py-12 text-center text-xs text-muted-foreground dark:border-white/10 dark:bg-[#111622]">
            暂无相关商品数据
          </div>
        ) : null}
      </div>

      {/* 桌面端连续编辑表格 */}
      <div className="hidden overflow-hidden rounded-[28px] border border-black/8 bg-white shadow-xs dark:border-white/10 dark:bg-[#111622] md:block">
        <div className="overflow-x-auto custom-scrollbar">
          <table className="w-full border-collapse text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-black/[0.06] bg-black/[0.025] text-xs font-bold text-muted-foreground dark:border-white/[0.07] dark:bg-white/[0.03]">
                <th className="w-12 px-3 py-3.5 text-center">#</th>
                <th className="w-16 px-3 py-3.5 text-center">封面</th>
                <th className="min-w-[160px] px-3 py-3.5">商品名称 / 分类</th>
                <th className="w-48 px-3 py-3.5 sm:w-56">货品编码 (SKU)</th>
                <th className="w-36 px-3 py-3.5 sm:w-44">进货单价（元）</th>
                <th className="w-24 px-3 py-3.5 text-center">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.06] dark:divide-white/[0.06]">
              {items.map((item, idx) => {
                const orig = getInitialValues(item);
                const currentDraft = drafts[item.id] || orig;
                const rowChanged = isChanged(item);
                const isRowSaving = savingIds[item.id];

                return (
                  <tr
                    key={item.id}
                    className={cn(
                      "transition-colors hover:bg-black/[0.02] dark:hover:bg-white/[0.025]",
                      rowChanged && "bg-amber-500/[0.04] dark:bg-amber-500/[0.08]"
                    )}
                  >
                    <td className="px-3 py-3 text-center font-mono text-xs font-semibold tabular-nums text-muted-foreground">
                      {idx + 1}
                    </td>

                    <td className="px-3 py-3 text-center">
                      <div className="mx-auto flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-black/8 bg-black/[0.025] dark:border-white/10 dark:bg-white/[0.04]">
                        {item.image ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={item.image} alt="" className="h-full w-full object-cover" />
                        ) : (
                          <ImageIcon size={15} className="text-muted-foreground/40" />
                        )}
                      </div>
                    </td>

                    <td className="px-3 py-3">
                      <p className="line-clamp-1 font-bold leading-snug text-foreground">{item.name}</p>
                      <div className="mt-1 flex items-center gap-1.5">
                        {item.categoryName ? (
                          <span className="rounded-full border border-teal-500/20 bg-teal-500/10 px-2 py-0.5 text-[10.5px] font-semibold text-teal-700 dark:text-teal-300">
                            {item.categoryName}
                          </span>
                        ) : null}
                        {item.shopName ? (
                          <span className="rounded-full border border-sky-500/20 bg-sky-500/10 px-2 py-0.5 text-[10.5px] font-semibold text-sky-700 dark:text-sky-300">
                            {item.shopName}
                          </span>
                        ) : null}
                      </div>
                    </td>

                    <td className="px-3 py-3">
                      <input
                        type="text"
                        value={currentDraft.sku}
                        onChange={(e) => handleFieldChange(item.id, "sku", e.target.value, item)}
                        placeholder="暂无编号"
                        className={cn(
                          "h-9 w-full rounded-full border px-3.5 font-mono text-xs outline-none transition-colors placeholder:text-muted-foreground/45 sm:text-[13px]",
                          currentDraft.sku !== orig.sku
                            ? "border-amber-500/60 bg-amber-500/10 font-bold text-amber-700 dark:text-amber-300"
                            : "border-black/10 bg-black/[0.02] text-foreground focus:border-foreground/30 focus:bg-white dark:border-white/10 dark:bg-white/[0.04] dark:focus:bg-[#0e131e]"
                        )}
                      />
                    </td>

                    <td className="px-3 py-3">
                      <div className="relative flex items-center">
                        <span className="pointer-events-none absolute left-3.5 font-mono text-xs font-semibold text-muted-foreground">¥</span>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={currentDraft.costPrice}
                          onChange={(e) => handleFieldChange(item.id, "costPrice", e.target.value, item)}
                          className={cn(
                            "h-9 w-full rounded-full border pl-7.5 pr-3.5 font-mono text-xs tabular-nums outline-none transition-colors sm:text-[13px]",
                            currentDraft.costPrice !== orig.costPrice
                              ? "border-amber-500/60 bg-amber-500/10 font-bold text-amber-700 dark:text-amber-300"
                              : "border-black/10 bg-black/[0.02] text-foreground focus:border-foreground/30 focus:bg-white dark:border-white/10 dark:bg-white/[0.04] dark:focus:bg-[#0e131e]"
                          )}
                        />
                      </div>
                    </td>

                    <td className="px-3 py-3 text-center">
                      {rowChanged ? (
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              void handleSaveRow(item);
                            }}
                            disabled={isRowSaving}
                            className="flex h-7.5 w-7.5 cursor-pointer items-center justify-center rounded-full bg-emerald-600 text-white transition-opacity hover:opacity-90"
                            title="保存本行修改"
                          >
                            <Check size={13.5} strokeWidth={3} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleResetRow(item)}
                            disabled={isRowSaving}
                            className="flex h-7.5 w-7.5 cursor-pointer items-center justify-center rounded-full border border-black/10 text-muted-foreground transition-colors hover:bg-black/[0.05] hover:text-foreground dark:border-white/12 dark:hover:bg-white/[0.08]"
                            title="撤销修改"
                          >
                            <RotateCcw size={13} />
                          </button>
                        </div>
                      ) : (
                        <span className="text-[11px] text-muted-foreground/45">未变动</span>
                      )}
                    </td>
                  </tr>
                );
              })}

              {items.length === 0 && !isLoading ? (
                <tr>
                  <td colSpan={6} className="py-14 text-center text-xs text-muted-foreground">
                    暂无相关商品数据
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
