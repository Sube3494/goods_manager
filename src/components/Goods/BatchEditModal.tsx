"use client";

import { useState, useEffect, useMemo } from "react";
import { X, Tag, Truck, CheckCircle, Activity, FileText, Settings, Layers, CalendarClock, Eye } from "lucide-react";
import { createPortal } from "react-dom";
import { Category, Supplier } from "@/lib/types";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { cn } from "@/lib/utils";

interface BatchEditModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (data: {
    categoryId?: string;
    supplierId?: string;
    isPublic?: boolean;
    isDiscontinued?: boolean;
    costPrice?: number;
    stock?: number;
    isShelfLife?: boolean;
    shelfLifeDays?: number;
  }) => void;
  categories: Category[];
  suppliers: Supplier[];
  selectedCount: number;
  hideProductionStatus?: boolean;
  hideVisibilityControl?: boolean;
}

const Switch = ({ checked, onChange }: { checked: boolean; onChange: (val: boolean) => void }) => {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onChange(!checked);
      }}
      className={cn(
        "relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none",
        checked ? "bg-emerald-500" : "bg-black/20 dark:bg-white/15"
      )}
    >
      <span
        className={cn(
          "pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm ring-0 transition-transform duration-200",
          checked ? "translate-x-5" : "translate-x-0"
        )}
      />
    </button>
  );
};

const BatchEditForm = ({
  onClose,
  onConfirm,
  categories,
  suppliers,
  selectedCount,
  hideProductionStatus = false,
  hideVisibilityControl = false,
}: Omit<BatchEditModalProps, "isOpen">) => {
  const [categoryId, setCategoryId] = useState<string>("keep");
  const [supplierId, setSupplierId] = useState<string>("keep");
  const [productionStatus, setProductionStatus] = useState<string>("keep");
  const [visibility, setVisibility] = useState<string>("keep");
  const [costPrice, setCostPrice] = useState<string>("");
  const [stock, setStock] = useState<string>("");

  const [isShelfLifeActive, setIsShelfLifeActive] = useState<boolean>(false);
  const [displayShelfLifeVal, setDisplayShelfLifeVal] = useState<string>("");
  const [shelfLifeUnit, setShelfLifeUnit] = useState<"day" | "month" | "year">("day");

  const calculatedDays = useMemo(() => {
    if (!displayShelfLifeVal || isNaN(Number(displayShelfLifeVal))) return 0;
    const val = Number(displayShelfLifeVal);
    if (shelfLifeUnit === "day") return val;
    if (shelfLifeUnit === "month") return val * 30;
    return val * 365;
  }, [displayShelfLifeVal, shelfLifeUnit]);

  const isSubmitDisabled =
    categoryId === "keep" &&
    supplierId === "keep" &&
    (hideProductionStatus || productionStatus === "keep") &&
    (hideVisibilityControl || visibility === "keep") &&
    costPrice.trim() === "" &&
    stock.trim() === "" &&
    !isShelfLifeActive;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const data: {
      categoryId?: string;
      supplierId?: string;
      isPublic?: boolean;
      isDiscontinued?: boolean;
      costPrice?: number;
      stock?: number;
      isShelfLife?: boolean;
      shelfLifeDays?: number;
    } = {};

    if (categoryId !== "keep") data.categoryId = categoryId;
    if (supplierId !== "keep") data.supplierId = supplierId;
    if (!hideProductionStatus && productionStatus !== "keep") data.isDiscontinued = productionStatus === "discontinued";
    if (!hideVisibilityControl && visibility !== "keep") data.isPublic = visibility === "public";
    if (costPrice.trim() !== "") data.costPrice = parseFloat(costPrice);
    if (stock.trim() !== "") data.stock = parseInt(stock, 10);

    if (isShelfLifeActive) {
      data.isShelfLife = true;
      if (calculatedDays > 0) {
        data.shelfLifeDays = calculatedDays;
      }
    }

    onConfirm(data);
    onClose();
  };

  return (
    <div
      className="relative flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-[28px] border border-black/10 bg-white shadow-2xl dark:border-white/12 dark:bg-[#111622]"
      onClick={(e) => e.stopPropagation()}
    >
      {/* 顶栏 */}
      <div className="flex items-center justify-between gap-3 border-b border-black/[0.06] px-5 py-4 dark:border-white/[0.07] sm:px-6 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-sky-500/20 bg-sky-500/10 text-sky-600 dark:text-sky-400">
            <Settings size={17} />
          </div>
          <div className="min-w-0">
            <h3 className="text-base font-black text-foreground truncate">批量修改商品</h3>
            <p className="mt-0.5 text-[11px] font-medium text-muted-foreground truncate">
              已选中 <span className="font-mono font-bold tabular-nums text-sky-600 dark:text-sky-400">{selectedCount}</span> 个商品项进行联动配置
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="关闭弹窗"
          className="flex h-8.5 w-8.5 shrink-0 items-center justify-center rounded-full border border-black/10 text-muted-foreground transition-colors hover:bg-black/5 hover:text-foreground dark:border-white/12 dark:hover:bg-white/10 cursor-pointer"
        >
          <X size={16} />
        </button>
      </div>

      {/* 主表单 */}
      <form onSubmit={handleSubmit} className="flex flex-col min-h-0 flex-1 overflow-hidden">
        <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-6 space-y-5 overscroll-contain custom-scrollbar">
          {/* 区块一：商品基础属性设置 */}
          <div className="rounded-2xl border border-black/[0.07] bg-black/[0.015] p-4 sm:p-5 space-y-4 dark:border-white/[0.07] dark:bg-white/[0.02]">
            <h4 className="flex items-center gap-1.5 border-b border-black/[0.06] pb-2.5 text-xs font-black tracking-wide text-muted-foreground dark:border-white/[0.06]">
              <Layers size={13} className="text-sky-600 dark:text-sky-400" />
              <span>货品基本属性修改</span>
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* 目标分类 */}
              <div className="space-y-1.5">
                <label className="flex items-center gap-1.5 px-1 text-xs font-bold text-muted-foreground">
                  <Tag size={13} className="text-teal-600 dark:text-teal-400" /> 目标分类
                </label>
                <CustomSelect
                  value={categoryId}
                  onChange={setCategoryId}
                  searchable={true}
                  searchPlaceholder="搜索分类..."
                  options={[
                    { value: "keep", label: "保持原分类" },
                    ...categories.map((c) => ({ value: c.id, label: c.name })),
                  ]}
                  triggerClassName="w-full rounded-full bg-white dark:bg-white/[0.04] border border-black/10 dark:border-white/12 h-10 px-4 text-xs"
                />
              </div>

              {/* 目标供应商 */}
              <div className="space-y-1.5">
                <label className="flex items-center gap-1.5 px-1 text-xs font-bold text-muted-foreground">
                  <Truck size={13} className="text-sky-600 dark:text-sky-400" /> 目标供应商
                </label>
                <CustomSelect
                  value={supplierId}
                  onChange={setSupplierId}
                  searchable={true}
                  searchPlaceholder="搜索供应商..."
                  options={[
                    { value: "keep", label: "保持原供应商" },
                    ...suppliers.map((s) => ({ value: s.id, label: s.name })),
                  ]}
                  triggerClassName="w-full rounded-full bg-white dark:bg-white/[0.04] border border-black/10 dark:border-white/12 h-10 px-4 text-xs"
                />
              </div>

              {/* 生产状态 */}
              {!hideProductionStatus && (
                <div className="space-y-1.5">
                  <label className="flex items-center gap-1.5 px-1 text-xs font-bold text-muted-foreground">
                    <Activity size={13} className="text-rose-500" /> 生产状态
                  </label>
                  <CustomSelect
                    value={productionStatus}
                    onChange={setProductionStatus}
                    options={[
                      { value: "keep", label: "保持当前状态" },
                      { value: "active", label: "正常生产中" },
                      { value: "discontinued", label: "标记为已停产" },
                    ]}
                    triggerClassName="w-full rounded-full bg-white dark:bg-white/[0.04] border border-black/10 dark:border-white/12 h-10 px-4 text-xs"
                  />
                </div>
              )}

              {/* 进货单价 */}
              <div className="space-y-1.5">
                <label className="flex items-center gap-1.5 px-1 text-xs font-bold text-muted-foreground">
                  <Tag size={13} className="rotate-90 text-amber-500" /> 进货单价
                </label>
                <div className="relative">
                  <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 font-mono text-xs font-bold text-muted-foreground">
                    ¥
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    placeholder="保持原单价"
                    value={costPrice}
                    onChange={(e) => setCostPrice(e.target.value)}
                    className="h-10 w-full rounded-full border border-black/10 bg-white pl-8 pr-4 font-mono text-xs font-bold tabular-nums text-foreground outline-none transition-colors focus:border-sky-500/50 dark:border-white/12 dark:bg-white/[0.04]"
                  />
                </div>
              </div>

              {/* 批量库存 */}
              <div className="space-y-1.5">
                <label className="flex items-center gap-1.5 px-1 text-xs font-bold text-muted-foreground">
                  <Layers size={13} className="text-teal-600 dark:text-teal-400" /> 批量库存
                </label>
                <input
                  type="number"
                  min="0"
                  placeholder="保持原库存"
                  value={stock}
                  onChange={(e) => setStock(e.target.value)}
                  className="h-10 w-full rounded-full border border-black/10 bg-white px-4 font-mono text-xs font-bold tabular-nums text-foreground outline-none transition-colors focus:border-sky-500/50 dark:border-white/12 dark:bg-white/[0.04]"
                />
              </div>

              {/* 展示权限 */}
              {!hideVisibilityControl && (
                <div className="space-y-1.5">
                  <label className="flex items-center gap-1.5 px-1 text-xs font-bold text-muted-foreground">
                    <Eye size={13} className="text-sky-600 dark:text-sky-400" /> 展示权限
                  </label>
                  <CustomSelect
                    value={visibility}
                    onChange={setVisibility}
                    options={[
                      { value: "keep", label: "保持原权限" },
                      { value: "public", label: "公开可见" },
                      { value: "private", label: "仅自己可见" },
                    ]}
                    triggerClassName="w-full rounded-full bg-white dark:bg-white/[0.04] border border-black/10 dark:border-white/12 h-10 px-4 text-xs"
                  />
                </div>
              )}
            </div>
          </div>

          {/* 区块二：批次保质期设置 */}
          <div className="rounded-2xl border border-black/[0.07] bg-black/[0.015] p-4 sm:p-5 space-y-4 dark:border-white/[0.07] dark:bg-white/[0.02]">
            <h4 className="flex items-center gap-1.5 border-b border-black/[0.06] pb-2.5 text-xs font-black tracking-wide text-muted-foreground dark:border-white/[0.06]">
              <CalendarClock size={13} className="text-emerald-600 dark:text-emerald-400" />
              <span>批次保质期设置</span>
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
              {/* 开关 */}
              <div className="space-y-1.5">
                <label className="flex items-center gap-1.5 px-1 text-xs font-bold text-muted-foreground">
                  <Activity size={13} className="text-emerald-600 dark:text-emerald-400" /> 批量设置保质期
                </label>

                <div
                  onClick={() => setIsShelfLifeActive(!isShelfLifeActive)}
                  className={cn(
                    "flex h-10 w-full cursor-pointer select-none items-center justify-between rounded-full border px-4 transition-colors",
                    isShelfLifeActive
                      ? "border-emerald-500/25 bg-emerald-500/8 text-emerald-600 dark:text-emerald-400"
                      : "border-black/10 bg-white hover:bg-black/[0.02] dark:border-white/12 dark:bg-white/[0.04] dark:hover:bg-white/[0.06]"
                  )}
                >
                  <span
                    className={cn(
                      "text-xs font-bold",
                      isShelfLifeActive ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground"
                    )}
                  >
                    {isShelfLifeActive ? "批量统一设置保质期" : "保持原有保质期不变"}
                  </span>

                  <Switch checked={isShelfLifeActive} onChange={(val) => setIsShelfLifeActive(val)} />
                </div>
              </div>

              {/* 保质期时长 */}
              <div className="space-y-1.5">
                <label
                  className={cn(
                    "flex items-center gap-1.5 px-1 text-xs font-bold transition-colors",
                    isShelfLifeActive ? "text-muted-foreground" : "text-muted-foreground/45"
                  )}
                >
                  <FileText size={13} className={isShelfLifeActive ? "text-sky-600 dark:text-sky-400" : "opacity-45"} />
                  保质期时长 {isShelfLifeActive && <span className="text-rose-500">*</span>}
                </label>

                <div
                  className={cn(
                    "transition-opacity",
                    isShelfLifeActive ? "opacity-100 pointer-events-auto" : "opacity-40 pointer-events-none"
                  )}
                >
                  <div className="flex h-10 w-full items-center overflow-hidden rounded-full border border-black/10 bg-white focus-within:border-sky-500/50 dark:border-white/12 dark:bg-white/[0.04]">
                    <input
                      required={isShelfLifeActive}
                      disabled={!isShelfLifeActive}
                      type="number"
                      min="1"
                      placeholder={
                        !isShelfLifeActive
                          ? "保持原天数不变"
                          : shelfLifeUnit === "day"
                            ? "例如：30"
                            : shelfLifeUnit === "month"
                              ? "例如：9"
                              : "例如：2"
                      }
                      value={isShelfLifeActive ? displayShelfLifeVal : ""}
                      onChange={(e) => setDisplayShelfLifeVal(e.target.value)}
                      className="h-full flex-1 border-0 bg-transparent px-4 font-mono text-xs font-bold tabular-nums text-foreground outline-none placeholder:font-sans placeholder:font-normal placeholder:text-[11px]"
                    />
                    <div className="h-5 w-px shrink-0 bg-black/10 dark:bg-white/12" />
                    <CustomSelect
                      value={shelfLifeUnit}
                      onChange={(val) => setShelfLifeUnit(val as "day" | "month" | "year")}
                      options={[
                        { value: "day", label: "天" },
                        { value: "month", label: "月" },
                        { value: "year", label: "年" },
                      ]}
                      placeholder="单位"
                      className="h-full w-[78px] shrink-0"
                      triggerClassName="!bg-transparent !border-0 hover:!bg-transparent dark:hover:!bg-transparent focus:!ring-0 px-3 text-xs font-bold text-foreground h-full flex items-center justify-between cursor-pointer rounded-r-full !shadow-none"
                    />
                  </div>
                  {isShelfLifeActive && calculatedDays > 0 && shelfLifeUnit !== "day" && (
                    <p className="pt-1.5 pl-2 text-[11px] font-medium text-muted-foreground">
                      折合天数：<span className="font-mono font-bold tabular-nums text-emerald-600 dark:text-emerald-400">{calculatedDays}</span> 天
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* 分区底栏 */}
        <div className="flex flex-row items-center justify-end gap-2.5 border-t border-black/[0.06] bg-black/[0.015] px-5 py-3.5 dark:border-white/[0.07] dark:bg-white/[0.02] sm:px-6 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 sm:flex-none h-10 rounded-full border border-black/10 bg-white px-5 text-xs font-bold text-muted-foreground transition-colors hover:bg-black/5 hover:text-foreground dark:border-white/12 dark:bg-white/[0.04] dark:hover:bg-white/10 cursor-pointer"
          >
            取消
          </button>
          <button
            type="submit"
            disabled={isSubmitDisabled}
            className="flex-1 sm:flex-none inline-flex h-10 items-center justify-center gap-1.5 rounded-full bg-foreground px-6 text-xs font-bold text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45 dark:bg-white dark:text-black cursor-pointer"
          >
            <CheckCircle size={15} />
            确认修改所选商品
          </button>
        </div>
      </form>
    </div>
  );
};

export const BatchEditModal = ({
  isOpen,
  onClose,
  onConfirm,
  categories,
  suppliers,
  selectedCount,
  hideProductionStatus = false,
  hideVisibilityControl = false,
}: BatchEditModalProps) => {
  useEffect(() => {
    if (!isOpen) return;
    const originalStyle = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = originalStyle;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (typeof document === "undefined" || !isOpen) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-60000 flex items-center justify-center bg-black/55 p-3 sm:p-4"
      onClick={onClose}
    >
      <BatchEditForm
        onClose={onClose}
        onConfirm={onConfirm}
        categories={categories}
        suppliers={suppliers}
        selectedCount={selectedCount}
        hideProductionStatus={hideProductionStatus}
        hideVisibilityControl={hideVisibilityControl}
      />
    </div>,
    document.body
  );
};
