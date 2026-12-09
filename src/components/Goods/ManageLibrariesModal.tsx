"use client";

import { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { X, Plus, Trash2, Edit3, Check, Loader2, Layers } from "lucide-react";
import { useToast } from "@/components/ui/Toast";

interface Library {
  id: string;
  name: string;
  code: string;
  isPublic: boolean;
}

interface ManageLibrariesModalProps {
  isOpen: boolean;
  onClose: () => void;
  libraries: Library[];
  onUpdate: () => void;
}

export function ManageLibrariesModal({
  isOpen,
  onClose,
  libraries,
  onUpdate,
}: ManageLibrariesModalProps) {
  const { showToast } = useToast();
  const [isSaving, setIsSaving] = useState(false);
  const [newLibName, setNewLibName] = useState("");

  // 行内编辑状态
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");

  useEffect(() => {
    if (!isOpen) return;
    const originalStyle = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (editingId) {
        setEditingId(null);
        return;
      }
      onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = originalStyle;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, editingId, onClose]);

  if (typeof document === "undefined" || !isOpen) return null;

  // 创建新商品库
  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLibName.trim()) return;

    setIsSaving(true);
    try {
      const res = await fetch("/api/product-libraries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newLibName.trim(),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || "创建商品库失败");
      }

      showToast("商品库创建成功", "success");
      setNewLibName("");
      onUpdate();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : "创建商品库失败", "error");
    } finally {
      setIsSaving(false);
    }
  };

  // 保存单行修改 (编辑商品库)
  const handleSaveEdit = async (id: string) => {
    if (!editingName.trim()) return;
    try {
      const res = await fetch(`/api/product-libraries/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editingName.trim(),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || "修改失败");
      }

      showToast("修改成功", "success");
      setEditingId(null);
      onUpdate();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : "修改失败", "error");
    }
  };

  // 删除商品库
  const handleDelete = async (id: string) => {
    if (!window.confirm("确定要删除这个商品库吗？该操作不可逆！")) return;

    try {
      const res = await fetch(`/api/product-libraries/${id}`, {
        method: "DELETE",
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || "删除失败");
      }

      showToast("商品库已成功删除", "success");
      onUpdate();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : "删除失败", "error");
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-60000 flex items-center justify-center bg-black/55 p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="relative flex max-h-[85vh] w-full max-w-xl flex-col overflow-hidden rounded-[28px] border border-black/10 bg-white shadow-2xl dark:border-white/12 dark:bg-[#111622]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 顶栏 */}
        <div className="flex items-center justify-between gap-3 border-b border-black/[0.06] px-5 py-4 dark:border-white/[0.07] sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-sky-500/20 bg-sky-500/10 text-sky-600 dark:text-sky-400">
              <Layers size={17} />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-black tracking-tight text-foreground truncate">管理商品模板库</h2>
              <p className="mt-0.5 text-[11px] font-medium text-muted-foreground truncate">
                配置商品库档案名称，系统内置库仅支持改名
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8.5 w-8.5 shrink-0 items-center justify-center rounded-full border border-black/10 text-muted-foreground transition-colors hover:bg-black/5 hover:text-foreground dark:border-white/12 dark:hover:bg-white/10 cursor-pointer"
            aria-label="关闭"
          >
            <X size={16} />
          </button>
        </div>

        {/* 新增商品库表单 */}
        <form
          onSubmit={handleCreate}
          className="flex flex-col gap-2.5 border-b border-black/[0.06] bg-black/[0.015] px-5 py-4 dark:border-white/[0.07] dark:bg-white/[0.02] sm:flex-row sm:items-center sm:px-6"
        >
          <div className="flex-1">
            <input
              type="text"
              placeholder="输入新商品库名称..."
              value={newLibName}
              onChange={(e) => setNewLibName(e.target.value)}
              className="h-10 w-full rounded-full border border-black/10 bg-white px-4 text-xs sm:text-sm font-medium text-foreground outline-none transition-colors placeholder:text-muted-foreground/70 focus:border-sky-500/50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-white/12 dark:bg-white/[0.04]"
              disabled={isSaving}
            />
          </div>
          <button
            type="submit"
            disabled={isSaving || !newLibName.trim()}
            className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-full bg-foreground px-5 text-xs font-bold text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45 dark:bg-white dark:text-black cursor-pointer"
          >
            {isSaving ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} strokeWidth={2.5} />}
            新增商品库
          </button>
        </form>

        {/* 商品库列表 */}
        <div className="max-h-[48vh] flex-1 overflow-y-auto px-5 py-4 custom-scrollbar sm:px-6">
          <div className="overflow-hidden rounded-2xl border border-black/[0.08] bg-white dark:border-white/[0.08] dark:bg-white/[0.02]">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-black/[0.06] bg-black/[0.02] text-[11px] font-bold text-muted-foreground dark:border-white/[0.06] dark:bg-white/[0.03]">
                  <th className="px-4 py-2.5 sm:px-5">商品库名称</th>
                  <th className="px-4 py-2.5 text-right sm:px-5">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.06] dark:divide-white/[0.06]">
                {libraries.map((lib) => {
                  const isSystem = lib.code === "public" || lib.code === "secret";
                  const isEditing = editingId === lib.id;

                  return (
                    <tr
                      key={lib.id}
                      className="transition-colors hover:bg-black/[0.02] dark:hover:bg-white/[0.03]"
                    >
                      <td className="px-4 py-3 font-semibold text-foreground sm:px-5">
                        {isEditing ? (
                          <div className="flex items-center gap-2 w-full">
                            <input
                              type="text"
                              value={editingName}
                              onChange={(e) => setEditingName(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  void handleSaveEdit(lib.id);
                                }
                              }}
                              className="h-8.5 min-w-[80px] max-w-[12rem] flex-1 rounded-full border border-black/12 bg-white px-3.5 text-xs sm:text-sm font-semibold text-foreground outline-none transition-colors focus:border-sky-500/50 dark:border-white/15 dark:bg-white/[0.05] sm:max-w-[18rem]"
                              autoFocus
                            />
                            <button
                              type="button"
                              onClick={() => void handleSaveEdit(lib.id)}
                              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-emerald-500/20 bg-emerald-500/10 text-emerald-600 transition-colors hover:bg-emerald-500/20 dark:text-emerald-400 cursor-pointer"
                              title="保存"
                            >
                              <Check size={14} />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-black/10 bg-black/[0.03] text-muted-foreground transition-colors hover:bg-black/10 hover:text-foreground dark:border-white/12 dark:bg-white/[0.04] dark:hover:bg-white/10 cursor-pointer"
                              title="取消"
                            >
                              <X size={14} />
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2">
                            <span className="text-xs sm:text-sm">{lib.name}</span>
                            {isSystem && (
                              <span className="inline-flex items-center rounded-full border border-sky-500/20 bg-sky-500/10 px-2 py-0.5 text-[10px] font-bold leading-none text-sky-600 dark:text-sky-400">
                                内置
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right sm:px-5">
                        <div className="flex justify-end gap-1.5">
                          {!isEditing && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingId(lib.id);
                                setEditingName(lib.name);
                              }}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-sky-500/10 hover:text-sky-600 dark:hover:text-sky-400 cursor-pointer"
                              title="编辑名称"
                            >
                              <Edit3 size={14} />
                            </button>
                          )}
                          {!isSystem && (
                            <button
                              type="button"
                              onClick={() => void handleDelete(lib.id)}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-rose-500/10 hover:text-rose-500 cursor-pointer"
                              title="删除"
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
