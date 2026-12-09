"use client";

import React, { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { X, Truck, Plus, Trash2, CheckCircle2, Camera, ExternalLink, Copy, ChevronDown, Check, Loader2 } from "lucide-react";
import { TrackingInfo } from "@/lib/types";
import { useToast } from "@/components/ui/Toast";
import { uploadFileWithChunking } from "@/lib/uploadWithChunking";
import { cn } from "@/lib/utils";

export interface TrackingNumberModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (trackingData: TrackingInfo[], paymentVouchers?: string[], shouldTransition?: boolean) => void;
  initialValue?: TrackingInfo[];
  paymentVouchers?: string[];
  paymentVoucher?: string;
  readOnly?: boolean;
  lockPackages?: boolean;
  onViewImages?: (images: string[], index?: number) => void;
  mode?: "all" | "payment" | "tracking" | "waybill";
}

const COURIER_OPTIONS = [
  "顺丰速运", "圆通速递", "中通快递", "中通快运", "申通快递", "韵达快递",
  "极兔速递", "EMS", "邮政快递", "京东快递", "德邦快递", "安能物流", "顺心捷达", "跨越速运", "优速快递", "其他"
];

const COURIER_CODES: Record<string, string> = {
  "顺丰速运": "shunfeng",
  "圆通速递": "yuantong",
  "中通快递": "zhongtong",
  "中通快运": "zhongtongkuaiyun",
  "申通快递": "shentong",
  "韵达快递": "yunda",
  "极兔速递": "jtexpress",
  "EMS": "ems",
  "邮政快递": "youzhengguonei",
  "京东快递": "jd",
  "德邦快递": "debangwuliu",
  "安能物流": "annengwuliu",
  "跨越速运": "kuayue",
  "优速快递": "yousu"
};

const getTrackingUrl = (num: string, courierName?: string) => {
  const code = courierName ? COURIER_CODES[courierName] : "";
  if (!num || !code) return null;
  return `https://www.kuaidi100.com/chaxun?com=${code}&nu=${num.trim()}`;
};

const CourierSelect: React.FC<{
  value: string;
  isStandard: boolean;
  onSelect: (val: string) => void;
  readOnly?: boolean;
}> = ({ value, isStandard, onSelect, readOnly }) => {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = React.useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState({ top: 0, left: 0, width: 0 });
  const menuRef = React.useRef<HTMLDivElement>(null);

  React.useLayoutEffect(() => {
    const updatePosition = () => {
      if (containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect();
        setCoords({
          top: rect.bottom,
          left: rect.left,
          width: rect.width,
        });
      }
    };

    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        containerRef.current &&
        !containerRef.current.contains(target) &&
        !menuRef.current?.contains(target)
      ) {
        setIsOpen(false);
      }
    };

    if (isOpen) {
      updatePosition();
      document.addEventListener("mousedown", handleClickOutside);
      window.addEventListener("scroll", updatePosition);
      window.addEventListener("resize", updatePosition);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("scroll", updatePosition);
      window.removeEventListener("resize", updatePosition);
    };
  }, [isOpen]);

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        disabled={readOnly}
        onClick={(e) => {
          e.stopPropagation();
          setIsOpen((prev) => !prev);
        }}
        className="flex h-10.5 w-full cursor-pointer items-center justify-between overflow-hidden rounded-2xl border border-black/10 bg-white px-3.5 text-sm font-medium text-foreground outline-none transition-colors hover:border-black/20 disabled:cursor-default disabled:opacity-70 dark:border-white/10 dark:bg-[#151c2b] dark:hover:border-white/20"
      >
        <span className="truncate">{isStandard ? value : "其他"}</span>
        <ChevronDown
          size={15}
          className={cn("shrink-0 text-muted-foreground transition-transform duration-150", isOpen && "rotate-180")}
        />
      </button>

      {isOpen && typeof document !== "undefined"
        ? createPortal(
            <div
              ref={menuRef}
              style={{
                position: "fixed",
                top: coords.top + 6,
                left: coords.left,
                width: coords.width,
                zIndex: 999999,
              }}
              className="max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-black/10 bg-white p-1.5 shadow-2xl dark:border-white/12 dark:bg-[#151c2b]"
            >
              <div className="max-h-60 space-y-0.5 overflow-y-auto px-0.5 custom-scrollbar">
                {COURIER_OPTIONS.map((opt) => {
                  const isSelected = (isStandard ? value : "其他") === opt;
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => {
                        onSelect(opt);
                        setIsOpen(false);
                      }}
                      className={cn(
                        "flex w-full cursor-pointer items-center justify-between rounded-xl px-3 py-2 text-left text-sm transition-colors",
                        isSelected
                          ? "bg-foreground font-bold text-background dark:bg-white dark:text-black"
                          : "font-medium text-foreground/80 hover:bg-black/[0.04] hover:text-foreground dark:hover:bg-white/[0.06]"
                      )}
                    >
                      <span>{opt}</span>
                      {isSelected ? <Check size={13} strokeWidth={3} /> : null}
                    </button>
                  );
                })}
              </div>
            </div>,
            document.body
          )
        : null}
    </div>
  );
};

const TrackingNumberModal: React.FC<TrackingNumberModalProps> = ({
  isOpen,
  onClose,
  onConfirm,
  initialValue = [],
  paymentVouchers: paymentVouchersProp,
  paymentVoucher: paymentVoucherProp,
  readOnly = false,
  lockPackages = false,
  onViewImages,
  mode = "all",
}) => {
  const { showToast } = useToast();
  const [rows, setRows] = useState<TrackingInfo[]>([]);
  const [paymentVouchers, setPaymentVouchers] = useState<string[]>([]);
  const [isUploadingVoucher, setIsUploadingVoucher] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [hoveredZone, setHoveredZone] = useState<{ type: "payment" | "waybill"; index?: number } | null>(null);

  useEffect(() => {
    const handle = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(handle);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  const [prevInitialValue, setPrevInitialValue] = useState(initialValue);
  if (isOpen && initialValue && initialValue !== prevInitialValue) {
    setPrevInitialValue(initialValue);
    setRows(initialValue.length > 0 ? initialValue : [{ courier: "顺丰速运", number: "" }]);
    const initialVouchers =
      paymentVouchersProp && paymentVouchersProp.length > 0
        ? paymentVouchersProp
        : paymentVoucherProp
          ? [paymentVoucherProp]
          : [];
    setPaymentVouchers(initialVouchers);
  }

  const addRow = () => {
    setRows([...rows, { courier: "顺丰速运", number: "" }]);
  };

  const removeRow = (index: number) => {
    if (rows.length === 1) return;
    setRows(rows.filter((_, i) => i !== index));
  };

  const updateRow = React.useCallback((index: number, field: keyof TrackingInfo, value: string | string[]) => {
    setRows((prev) => {
      const newRows = [...prev];
      newRows[index] = { ...newRows[index], [field]: value } as TrackingInfo;
      return newRows;
    });
  }, []);

  const handleSubmit = (e: React.FormEvent, shouldTransition: boolean = true) => {
    e.preventDefault();
    if (readOnly) return;
    const validRows = rows.filter(
      (r) => r.number.trim() || (r.waybillImages && r.waybillImages.length > 0) || r.waybillImage
    );
    onConfirm(validRows, paymentVouchers, shouldTransition);
    onClose();
  };

  const handleFileUpload = React.useCallback(
    async (files: FileList | File[], type: "payment" | "waybill", rowIndex?: number) => {
      if (!files || files.length === 0) return;

      if (type === "payment") setIsUploadingVoucher(true);

      const uploadPromises = Array.from(files).map(async (file) => {
        try {
          const result = await uploadFileWithChunking(file, type === "payment" ? "vouchers" : "labels");
          return result.url as string;
        } catch (error) {
          console.error(`${type} upload failed:`, error);
        }
        return null;
      });

      try {
        const results = await Promise.all(uploadPromises);
        const urls = results.filter((url): url is string => !!url);

        if (urls.length > 0) {
          if (type === "payment") {
            setPaymentVouchers((prev) => [...prev, ...urls]);
            showToast(`成功上传 ${urls.length} 张支付凭证`, "success");
          } else if (type === "waybill" && typeof rowIndex === "number") {
            setRows((prev) => {
              const newRows = [...prev];
              const currentRow = newRows[rowIndex];
              const currentImages =
                currentRow.waybillImages || (currentRow.waybillImage ? [currentRow.waybillImage] : []);
              newRows[rowIndex] = { ...currentRow, waybillImages: [...currentImages, ...urls] };
              return newRows;
            });
            showToast(`成功上传 ${urls.length} 张物流面单`, "success");
          }
        } else {
          showToast("上传文件失败，请重试", "error");
        }
      } catch (error) {
        console.error("Critical upload error:", error);
        showToast("上传过程中发生意外错误", "error");
      } finally {
        if (type === "payment") setIsUploadingVoucher(false);
      }
    },
    [showToast]
  );

  const handlePasteUpload = React.useCallback(
    async (e: React.ClipboardEvent | ClipboardEvent, type: "payment" | "waybill", rowIndex?: number) => {
      const items = e.clipboardData?.items;
      if (!items) return;

      const imageItems = Array.from(items).filter((item) => item.type.startsWith("image/"));
      if (imageItems.length === 0) return;

      e.preventDefault();

      const files = imageItems.map((item) => item.getAsFile()).filter((file): file is File => file !== null);
      void handleFileUpload(files, type, rowIndex);
    },
    [handleFileUpload]
  );

  useEffect(() => {
    if (!isOpen) return;

    const handleGlobalPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.tagName === "INPUT" || target.tagName === "TEXTAREA") return;

      if (hoveredZone) {
        void handlePasteUpload(e, hoveredZone.type, hoveredZone.index);
      } else if (mode === "payment") {
        void handlePasteUpload(e, "payment");
      }
    };

    document.addEventListener("paste", handleGlobalPaste);
    return () => document.removeEventListener("paste", handleGlobalPaste);
  }, [isOpen, mode, hoveredZone, handlePasteUpload]);

  if (!mounted || !isOpen) return null;

  return createPortal(
    <div className="fixed inset-0 z-9999 flex items-center justify-center overflow-hidden p-3 sm:p-4">
      <div className="fixed inset-0 bg-black/55 animate-modal-overlay" onClick={onClose} />
      <div
        className={cn(
          "relative z-10 flex max-h-[min(90dvh,780px)] w-full max-w-2xl flex-col overflow-hidden rounded-[28px] border border-black/10 bg-white shadow-2xl animate-modal-content dark:border-white/12 dark:bg-[#111622]",
          mode === "payment" ? "min-h-[300px] sm:min-h-[340px]" : "min-h-[380px] sm:min-h-[460px]"
        )}
      >
        {/* 顶栏 */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-black/[0.06] px-5 py-4 dark:border-white/[0.07] sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <div
              className={cn(
                "flex h-9.5 w-9.5 shrink-0 items-center justify-center rounded-xl border",
                mode === "payment"
                  ? "border-emerald-500/20 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                  : "border-amber-500/20 bg-amber-500/10 text-amber-600 dark:text-amber-400"
              )}
            >
              {mode === "payment" ? <Camera size={18} /> : <Truck size={18} />}
            </div>
            <div className="min-w-0">
              <h3 className="truncate text-[16px] font-bold tracking-tight text-foreground sm:text-lg">
                {mode === "payment"
                  ? "上传支付凭证"
                  : mode === "tracking"
                    ? "录入物流单号"
                    : mode === "waybill"
                      ? "上传物流面单"
                      : "补全进货资料"}
              </h3>
              <p className="mt-0.5 truncate text-xs text-muted-foreground">
                {mode === "payment"
                  ? "上传付款成功截图，支持拖拽或 Ctrl+V 直接粘贴"
                  : mode === "tracking"
                    ? "填写物流快递公司与单号追踪信息"
                    : mode === "waybill"
                      ? "上传对应包裹的物流面单截图"
                      : "录入支付凭证与包裹物流追踪信息"}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="关闭弹窗"
            className="flex h-8.5 w-8.5 shrink-0 cursor-pointer items-center justify-center rounded-full border border-black/10 bg-black/[0.02] text-muted-foreground transition-colors hover:bg-black/[0.06] hover:text-foreground dark:border-white/10 dark:bg-white/[0.04] dark:hover:bg-white/[0.08]"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={(e) => handleSubmit(e, true)} className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <div
            className={cn(
              "flex-1 overflow-y-auto px-5 py-5 custom-scrollbar sm:px-6",
              mode !== "payment" ? "space-y-4" : "flex flex-col justify-center"
            )}
          >
            {mode !== "payment" &&
              rows.map((row, index) => {
                const isStandard = COURIER_OPTIONS.filter((o) => o !== "其他").includes(row.courier);
                const showCustomInput = !isStandard;
                const images =
                  row.waybillImages && row.waybillImages.length > 0
                    ? row.waybillImages
                    : row.waybillImage
                      ? [row.waybillImage]
                      : [];

                return (
                  <div
                    key={index}
                    className="group relative flex flex-col gap-4 rounded-2xl border border-black/[0.07] bg-black/[0.015] p-4 dark:border-white/[0.08] dark:bg-white/[0.02]"
                  >
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center rounded-full border border-black/8 bg-white px-2.5 py-0.5 font-mono text-[11px] font-bold text-muted-foreground dark:border-white/10 dark:bg-[#151c2b]">
                        包裹 #{index + 1}
                      </span>
                      {rows.length > 1 && !readOnly && !lockPackages && mode !== "waybill" ? (
                        <button
                          type="button"
                          onClick={() => removeRow(index)}
                          className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-rose-500/12 hover:text-rose-600 dark:hover:text-rose-400"
                          title="删除该包裹"
                        >
                          <Trash2 size={14} />
                        </button>
                      ) : null}
                    </div>

                    <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-[180px_1fr]">
                      <div className="space-y-1.5">
                        <label className="text-xs font-semibold text-muted-foreground">快递公司</label>
                        {showCustomInput ? (
                          <div className="relative">
                            <input
                              type="text"
                              placeholder="输入快递名称"
                              value={row.courier === "其他" ? "" : row.courier}
                              readOnly={readOnly || lockPackages || mode === "waybill"}
                              onChange={(e) => updateRow(index, "courier", e.target.value)}
                              className="h-10.5 w-full rounded-2xl border border-black/10 bg-white px-3.5 pr-9 text-sm text-foreground outline-none transition-colors focus:border-sky-500/45 read-only:opacity-70 dark:border-white/10 dark:bg-[#151c2b]"
                              onPaste={(e) => void handlePasteUpload(e, "waybill", index)}
                            />
                            {!readOnly && !lockPackages ? (
                              <button
                                type="button"
                                onClick={() => updateRow(index, "courier", "顺丰速运")}
                                className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer rounded-full p-1 text-muted-foreground hover:bg-black/[0.06] hover:text-foreground dark:hover:bg-white/[0.08]"
                                title="返回列表"
                              >
                                <X size={13} />
                              </button>
                            ) : null}
                          </div>
                        ) : (
                          <CourierSelect
                            value={row.courier}
                            isStandard={isStandard}
                            readOnly={readOnly || lockPackages}
                            onSelect={(val) => updateRow(index, "courier", val)}
                          />
                        )}
                      </div>

                      <div className="space-y-1.5">
                        <label className="text-xs font-semibold text-muted-foreground">快递单号</label>
                        <div className="relative">
                          <input
                            type="text"
                            placeholder={readOnly ? "未填写" : "请输入物流单号"}
                            value={row.number}
                            readOnly={readOnly || lockPackages || mode === "waybill"}
                            onChange={(e) => updateRow(index, "number", e.target.value)}
                            className="h-10.5 w-full rounded-2xl border border-black/10 bg-white px-3.5 pr-16 font-mono text-sm font-semibold text-foreground outline-none transition-colors placeholder:font-sans placeholder:font-normal placeholder:text-muted-foreground/45 focus:border-sky-500/45 read-only:opacity-70 dark:border-white/10 dark:bg-[#151c2b]"
                            onPaste={(e) => void handlePasteUpload(e, "waybill", index)}
                          />
                          <div className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center gap-0.5">
                            <button
                              type="button"
                              onClick={() => {
                                void navigator.clipboard.writeText(row.number);
                                showToast("单号已复制到剪贴板", "success");
                              }}
                              className="cursor-pointer rounded-full p-1.5 text-muted-foreground transition-colors hover:bg-black/[0.06] hover:text-foreground dark:hover:bg-white/[0.08]"
                              title="复制单号"
                            >
                              <Copy size={13.5} />
                            </button>
                            {(() => {
                              const url = getTrackingUrl(row.number, row.courier);
                              if (!url) return null;
                              return (
                                <button
                                  type="button"
                                  onClick={() => window.open(url, "_blank")}
                                  className="cursor-pointer rounded-full p-1.5 text-muted-foreground transition-colors hover:bg-sky-500/12 hover:text-sky-600 dark:hover:text-sky-400"
                                  title="快递 100 查询"
                                >
                                  <ExternalLink size={13.5} />
                                </button>
                              );
                            })()}
                          </div>
                        </div>
                      </div>
                    </div>

                    {mode !== "tracking" ? (
                      <div className="space-y-2 pt-1">
                        <label className="text-xs font-semibold text-muted-foreground">物流面单</label>
                        <div className="flex flex-wrap gap-2.5">
                          {images.map((img, imgIdx) => (
                            <div
                              key={imgIdx}
                              className="group/img relative h-20 w-28 overflow-hidden rounded-xl border border-black/10 bg-white dark:border-white/10 dark:bg-[#151c2b]"
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={img}
                                alt="物流面单"
                                className="h-full w-full cursor-pointer object-cover"
                                onClick={() => onViewImages?.(images, imgIdx)}
                              />
                              {!readOnly ? (
                                <div className="absolute inset-0 flex items-center justify-center bg-black/45 opacity-0 transition-opacity group-hover/img:opacity-100">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const newImages = [...images];
                                      newImages.splice(imgIdx, 1);
                                      updateRow(index, "waybillImages", newImages);
                                    }}
                                    className="cursor-pointer rounded-full bg-rose-600 p-1.5 text-white transition-opacity hover:opacity-90"
                                    title="移除"
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                </div>
                              ) : null}
                            </div>
                          ))}

                          {!readOnly ? (
                            <label
                              className={cn(
                                "group/up flex h-20 w-28 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed transition-colors",
                                hoveredZone?.type === "waybill" && hoveredZone.index === index
                                  ? "border-sky-500 bg-sky-500/10"
                                  : "border-black/15 bg-white hover:border-sky-500/50 hover:bg-sky-500/[0.04] dark:border-white/15 dark:bg-[#151c2b]"
                              )}
                              onMouseEnter={() => setHoveredZone({ type: "waybill", index })}
                              onMouseLeave={() => setHoveredZone(null)}
                              onDragOver={(e) => {
                                e.preventDefault();
                                setHoveredZone({ type: "waybill", index });
                              }}
                              onDragLeave={(e) => {
                                e.preventDefault();
                                setHoveredZone(null);
                              }}
                              onDrop={(e) => {
                                e.preventDefault();
                                setHoveredZone(null);
                                const files = e.dataTransfer.files;
                                if (files && files.length > 0) {
                                  void handleFileUpload(files, "waybill", index);
                                }
                              }}
                            >
                              <input
                                type="file"
                                accept="image/*"
                                multiple
                                className="hidden"
                                onChange={(e) => {
                                  if (e.target.files) void handleFileUpload(e.target.files, "waybill", index);
                                }}
                              />
                              <Camera size={18} className="text-muted-foreground transition-colors group-hover/up:text-sky-600 dark:group-hover/up:text-sky-400" />
                              <span className="text-[11px] font-semibold text-muted-foreground group-hover/up:text-foreground">
                                上传面单
                              </span>
                              <span className="text-[9.5px] text-muted-foreground/65">支持 Ctrl+V</span>
                            </label>
                          ) : null}

                          {images.length === 0 && readOnly ? (
                            <div className="flex h-20 w-28 items-center justify-center rounded-xl border border-dashed border-black/10 dark:border-white/10">
                              <span className="text-[11px] text-muted-foreground/60">暂无面单</span>
                            </div>
                          ) : null}
                        </div>
                      </div>
                    ) : null}
                  </div>
                );
              })}

            {mode !== "payment" && mode !== "waybill" && !readOnly && !lockPackages ? (
              <button
                type="button"
                onClick={addRow}
                className="flex h-11 w-full cursor-pointer items-center justify-center gap-1.5 rounded-2xl border border-dashed border-black/15 text-xs font-bold text-muted-foreground transition-colors hover:border-foreground/35 hover:bg-black/[0.02] hover:text-foreground dark:border-white/15 dark:hover:border-white/30 dark:hover:bg-white/[0.03]"
              >
                <Plus size={15} />
                <span>继续添加包裹</span>
              </button>
            ) : null}

            {mode !== "tracking" && mode !== "waybill" ? (
              <div
                className={cn(
                  "space-y-3",
                  mode === "all" && "border-t border-black/[0.06] pt-5 dark:border-white/[0.07]",
                  mode === "payment" && "flex w-full flex-col items-center"
                )}
              >
                <div className="flex items-center gap-2">
                  <Camera size={15} className="text-emerald-600 dark:text-emerald-400" />
                  <span className="text-xs font-bold text-foreground">支付凭证（必填）</span>
                </div>

                <div className={cn("flex flex-wrap gap-3", mode === "payment" && "justify-center")}>
                  {paymentVouchers.map((url, vIdx) => (
                    <div
                      key={vIdx}
                      className={cn(
                        "group/voucher relative overflow-hidden rounded-2xl border border-black/10 bg-black/[0.02] dark:border-white/10",
                        mode === "payment" ? "h-32 w-52 sm:h-40 sm:w-56" : "h-24 w-32 sm:h-28 sm:w-40"
                      )}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={url}
                        alt={`付款凭证 ${vIdx + 1}`}
                        className="h-full w-full cursor-zoom-in object-cover"
                        onClick={() => onViewImages?.(paymentVouchers, vIdx)}
                      />
                      {!readOnly ? (
                        <div className="absolute inset-0 flex items-center justify-center bg-black/45 opacity-0 transition-opacity group-hover/voucher:opacity-100">
                          <button
                            type="button"
                            onClick={() => setPaymentVouchers((prev) => prev.filter((_, i) => i !== vIdx))}
                            className="cursor-pointer rounded-full bg-rose-600 p-2 text-white transition-opacity hover:opacity-90"
                            title="移除凭证"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      ) : null}
                    </div>
                  ))}

                  {!readOnly ? (
                    <label
                      className={cn(
                        "group/up flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border border-dashed transition-colors",
                        mode === "payment" ? "h-32 w-52 sm:h-40 sm:w-56" : "h-24 w-32 sm:h-28 sm:w-40",
                        hoveredZone?.type === "payment"
                          ? "border-emerald-500 bg-emerald-500/10"
                          : "border-black/15 bg-black/[0.015] hover:border-emerald-500/50 hover:bg-emerald-500/[0.04] dark:border-white/15 dark:bg-white/[0.02]"
                      )}
                      onMouseEnter={() => setHoveredZone({ type: "payment" })}
                      onMouseLeave={() => setHoveredZone(null)}
                      onDragOver={(e) => {
                        e.preventDefault();
                        setHoveredZone({ type: "payment" });
                      }}
                      onDragLeave={(e) => {
                        e.preventDefault();
                        setHoveredZone(null);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        setHoveredZone(null);
                        const files = e.dataTransfer.files;
                        if (files && files.length > 0) {
                          void handleFileUpload(files, "payment");
                        }
                      }}
                    >
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        className="hidden"
                        onChange={(e) => {
                          if (e.target.files) void handleFileUpload(e.target.files, "payment");
                        }}
                        disabled={isUploadingVoucher}
                      />
                      <div className="flex h-10 w-10 items-center justify-center rounded-full border border-black/8 bg-white text-muted-foreground transition-colors group-hover/up:text-emerald-600 dark:border-white/10 dark:bg-[#151c2b] dark:group-hover/up:text-emerald-400">
                        {isUploadingVoucher ? <Loader2 size={18} className="animate-spin text-emerald-500" /> : <Camera size={18} />}
                      </div>
                      <div className="flex flex-col items-center">
                        <span className="text-xs font-bold text-foreground/85">
                          {isUploadingVoucher ? "上传中..." : "上传支付截图"}
                        </span>
                        <span className="mt-0.5 text-[10.5px] text-muted-foreground">支持 Ctrl+V 粘贴</span>
                      </div>
                    </label>
                  ) : null}
                </div>
              </div>
            ) : null}
          </div>

          {/* 底栏 */}
          <div className="flex shrink-0 items-center justify-between gap-2.5 border-t border-black/[0.06] bg-black/[0.015] px-5 py-3.5 dark:border-white/[0.07] dark:bg-white/[0.02] sm:px-6">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-10 shrink-0 cursor-pointer items-center justify-center rounded-full border border-black/10 bg-transparent px-4 text-sm font-semibold text-muted-foreground transition-colors hover:bg-black/[0.04] hover:text-foreground dark:border-white/12 dark:hover:bg-white/[0.06]"
            >
              取消
            </button>

            <div className="flex min-w-0 items-center gap-2">
              {readOnly ? (
                <div className="inline-flex h-10 items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-4 text-xs font-bold text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 size={15} className="shrink-0" />
                  <span className="truncate">数据已锁定</span>
                </div>
              ) : (
                <>
                  {mode !== "payment" ? (
                    <button
                      type="button"
                      onClick={(e) => handleSubmit(e, false)}
                      className="inline-flex h-10 shrink-0 cursor-pointer items-center justify-center rounded-full border border-amber-500/25 bg-amber-500/10 px-4 text-xs font-bold text-amber-700 transition-colors hover:bg-amber-500/18 dark:text-amber-300 sm:text-sm"
                    >
                      暂存
                    </button>
                  ) : null}
                  <button
                    type="submit"
                    onClick={(e: React.MouseEvent) => {
                      e.preventDefault();
                      handleSubmit(e as unknown as React.FormEvent, true);
                    }}
                    className="inline-flex h-10 min-w-0 cursor-pointer items-center gap-1.5 rounded-full bg-foreground px-5 text-xs font-bold text-background transition-opacity hover:opacity-90 dark:bg-white dark:text-black sm:text-sm"
                  >
                    <CheckCircle2 size={15} className="shrink-0" />
                    <span className="truncate">
                      {mode === "payment"
                        ? "保存提交"
                        : mode === "tracking"
                          ? "保存并发货"
                          : mode === "waybill"
                            ? "保存并完成"
                            : "保存录入"}
                    </span>
                  </button>
                </>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};

export default TrackingNumberModal;
