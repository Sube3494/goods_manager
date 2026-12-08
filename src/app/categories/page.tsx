"use client";

import { useCallback, useEffect, useState } from "react";
import { Layers, Plus, Search, X } from "lucide-react";
import { CategoryModal } from "@/components/Categories/CategoryModal";
import { ActionBar } from "@/components/ui/ActionBar";
import { Button } from "@/components/ui/button";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { ConfirmModal } from "@/components/ui/ConfirmModal";
import { ManagementListRow } from "@/components/ui/ManagementListRow";
import { useToast } from "@/components/ui/Toast";
import { useUser } from "@/hooks/useUser";
import { pinyinMatch } from "@/lib/pinyin";
import type { Category } from "@/lib/types";
import { cn } from "@/lib/utils";

const categoryFilters = [
  { value: "all", label: "全部分类" },
  { value: "populated", label: "有商品" },
  { value: "empty", label: "空分类" },
] as const;

type CategoryFilter = (typeof categoryFilters)[number]["value"];
type CountSort = "default" | "descending" | "ascending";

const countSortOptions: { value: CountSort; label: string }[] = [
  { value: "default", label: "按分类名称" },
  { value: "descending", label: "商品数从多到少" },
  { value: "ascending", label: "商品数从少到多" },
];

type DeleteRequest = {
  ids: string[];
  title: string;
  message: string;
};

const numberFormatter = new Intl.NumberFormat("zh-CN");

export default function CategoriesPage() {
  const { user } = useUser();
  const { showToast } = useToast();
  const [categories, setCategories] = useState<Category[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [filter, setFilter] = useState<CategoryFilter>("all");
  const [countSort, setCountSort] = useState<CountSort>("default");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category>();
  const [deleteRequest, setDeleteRequest] = useState<DeleteRequest>();
  const [isDeleting, setIsDeleting] = useState(false);

  const fetchCategories = useCallback(async () => {
    setIsLoading(true);
    setLoadFailed(false);
    try {
      const response = await fetch("/api/categories");
      if (!response.ok) throw new Error("Failed to fetch categories");
      const data: Category[] = await response.json();
      setCategories(data);
    } catch {
      setLoadFailed(true);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCategories();
  }, [fetchCategories]);

  function openCategory(category?: Category) {
    setEditingCategory(category);
    setIsModalOpen(true);
  }

  async function saveCategory(data: Partial<Category>) {
    try {
      const response = await fetch(
        editingCategory ? `/api/categories/${editingCategory.id}` : "/api/categories",
        {
          method: editingCategory ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(editingCategory ? { ...data, id: editingCategory.id } : data),
        },
      );
      if (!response.ok) {
        showToast("操作失败", "error");
        return;
      }
      showToast(editingCategory ? "分类更新成功" : "分类创建成功", "success");
      setIsModalOpen(false);
      await fetchCategories();
    } catch {
      showToast("请求失败", "error");
    }
  }

  async function deleteCategories() {
    if (!deleteRequest || isDeleting) return;
    setIsDeleting(true);
    try {
      const response = await fetch(`/api/categories/${deleteRequest.ids.join(",")}`, {
        method: "DELETE",
      });
      if (!response.ok) {
        const { error } = await response.json();
        showToast(error || "删除失败", "error");
        setDeleteRequest(undefined);
        return;
      }
      showToast(deleteRequest.ids.length === 1 ? "分类已删除" : "所选分类已删除", "success");
      setSelectedIds((current) => current.filter((id) => !deleteRequest.ids.includes(id)));
      setDeleteRequest(undefined);
      await fetchCategories();
    } catch {
      showToast("删除请求失败", "error");
    } finally {
      setIsDeleting(false);
    }
  }

  function updateSearch(value: string) {
    setSearchQuery(value);
    setSelectedIds([]);
  }

  function updateFilter(value: CategoryFilter) {
    if (value === filter) return;
    setFilter(value);
    setSelectedIds([]);
  }

  const populatedCount = categories.filter(({ count }) => count > 0).length;
  const totals: Record<CategoryFilter, number> = {
    all: categories.length,
    populated: populatedCount,
    empty: categories.length - populatedCount,
  };
  const query = searchQuery.trim();
  const visibleCategories = categories.filter(({ name, count }) => {
    const matchesFilter =
      filter === "all" || (filter === "populated" ? count > 0 : count === 0);
    return matchesFilter && pinyinMatch(name, query);
  });

  if (countSort !== "default") {
    visibleCategories.sort((a, b) =>
      countSort === "ascending" ? a.count - b.count : b.count - a.count,
    );
  }

  const selectedSet = new Set(selectedIds);
  const checkedIds = visibleCategories
    .filter(({ id }) => selectedSet.has(id))
    .map(({ id }) => id);
  const allChecked = visibleCategories.length > 0 && checkedIds.length === visibleCategories.length;
  const hasFilters = Boolean(query) || filter !== "all";

  return (
    <div className={cn("space-y-4 sm:space-y-6", checkedIds.length > 0 && "pb-16")}>
      <header className="flex items-center justify-between gap-3 sm:gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-4xl">分类管理</h1>
          <p className="mt-2 hidden text-lg text-muted-foreground md:block">维护商品分类，查看各分类的商品数量。</p>
        </div>
        {user && (
          <Button
            type="button"
            size="lg"
            onClick={() => openCategory()}
            className="h-9 shrink-0 gap-1.5 rounded-full px-3.5 text-xs font-bold shadow-md shadow-primary/20 hover:-translate-y-0.5 hover:shadow-primary/35 sm:h-10 sm:gap-2 sm:px-6 sm:text-sm"
          >
            <Plus className="size-4" aria-hidden="true" />
            新建分类
          </Button>
        )}
      </header>

      <div className="space-y-2.5 sm:space-y-3">
        <div className="flex h-10 items-center gap-2.5 rounded-full border border-border bg-white px-3.5 transition-colors focus-within:ring-2 focus-within:ring-primary/20 sm:h-11 sm:gap-3 sm:px-5 dark:border-white/10 dark:bg-white/5 dark:hover:bg-white/10">
          <Search size={17} className="shrink-0 text-muted-foreground sm:size-[18px]" aria-hidden="true" />
          <input
            type="text"
            aria-label="搜索分类"
            placeholder="搜索分类名称或拼音…"
            value={searchQuery}
            onChange={(event) => updateSearch(event.target.value)}
            className="h-full min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
          />
          {searchQuery && (
            <Button type="button" variant="ghost" size="icon-sm" className="rounded-full text-muted-foreground" aria-label="清除搜索" onClick={() => updateSearch("")}>
              <X aria-hidden="true" />
            </Button>
          )}
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-x-4 sm:gap-y-2">
          <div
            role="group"
            aria-label="筛选分类"
            className="grid w-full grid-cols-3 gap-0.5 rounded-full border border-border/60 bg-muted/40 p-1 sm:inline-flex sm:w-auto dark:border-white/10 dark:bg-white/5"
          >
            {categoryFilters.map(({ value, label }) => (
              <button
                key={value}
                type="button"
                aria-pressed={filter === value}
                onClick={() => updateFilter(value)}
                className={cn(
                  "inline-flex h-8 cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-full px-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:h-7 sm:gap-1.5 sm:px-3",
                  filter === value
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-muted-foreground hover:bg-background/70 hover:text-foreground dark:hover:bg-white/10",
                )}
              >
                <span>{label}</span>
                {!isLoading && !loadFailed && (
                  <span className="text-[11px] tabular-nums opacity-75">{numberFormatter.format(totals[value])}</span>
                )}
              </button>
            ))}
          </div>
          <div className="flex w-full min-w-0 items-center justify-between gap-3 sm:ml-auto sm:w-auto sm:justify-end">
            <span
              role="status"
              className={cn(
                "whitespace-nowrap pl-1 text-xs text-muted-foreground tabular-nums sm:pl-0",
                !isLoading && !loadFailed && !query && "sm:hidden",
              )}
            >
              {isLoading
                ? "加载中…"
                : loadFailed
                  ? "加载失败"
                  : query
                    ? `找到 ${numberFormatter.format(visibleCategories.length)} 个分类`
                    : `共 ${numberFormatter.format(visibleCategories.length)} 个分类`}
            </span>
            <CustomSelect
              value={countSort}
              onChange={(value) => {
                const option = countSortOptions.find((item) => item.value === value);
                if (option) setCountSort(option.value);
              }}
              options={countSortOptions}
              searchable={false}
              align="right"
              matchTriggerWidth={false}
              className="shrink-0"
              triggerClassName="h-8.5 whitespace-nowrap rounded-full border-border bg-white px-3 text-xs font-medium sm:h-9 dark:border-white/10 dark:bg-white/5"
            />
          </div>
        </div>
      </div>

      <section aria-label="商品分类" aria-busy={isLoading}>
        {isLoading ? (
          <div aria-hidden="true" className="space-y-2 sm:space-y-2.5">
            {Array.from({ length: 5 }, (_, index) => (
              <div key={index} className="glass-card h-15 rounded-2xl border border-border motion-safe:animate-pulse sm:h-16" />
            ))}
          </div>
        ) : loadFailed || visibleCategories.length === 0 ? (
          <div className="flex min-h-60 flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-border px-4 py-8 text-center">
            <div className="mb-1 grid size-12 place-items-center rounded-2xl bg-blue-500/10 text-blue-600 dark:text-blue-400">
              <Layers aria-hidden="true" size={22} />
            </div>
            <p className="font-bold text-foreground">
              {loadFailed ? "分类加载失败" : query ? "没有匹配的分类" : filter === "empty" ? "暂无空分类" : filter === "populated" ? "暂无有商品的分类" : "还没有分类"}
            </p>
            {loadFailed ? (
              <Button type="button" variant="outline" className="rounded-full px-4" onClick={fetchCategories}>重试</Button>
            ) : hasFilters ? (
              <Button type="button" variant="outline" className="rounded-full px-4" onClick={() => {
                updateSearch("");
                updateFilter("all");
              }}>
                清除筛选
              </Button>
            ) : user && (
              <Button type="button" variant="outline" className="rounded-full px-4" onClick={() => openCategory()}>新建分类</Button>
            )}
          </div>
        ) : (
          <ul className="space-y-2 sm:space-y-2.5">
            {visibleCategories.map((category) => (
              <ManagementListRow
                key={category.id}
                label="分类"
                name={category.name}
                icon={<Layers size={17} />}
                productCount={category.count}
                actions={user ? {
                  selected: selectedSet.has(category.id),
                  onSelect: () => setSelectedIds((current) =>
                    current.includes(category.id)
                      ? current.filter((id) => id !== category.id)
                      : [...current, category.id],
                  ),
                  onEdit: () => openCategory(category),
                  onDelete: () => setDeleteRequest({
                    ids: [category.id],
                    title: "删除分类",
                    message: `确定删除分类「${category.name}」吗？此操作不可恢复。`,
                  }),
                } : undefined}
              />
            ))}
          </ul>
        )}
      </section>

      {user && !isLoading && !loadFailed && (
        <ActionBar
          selectedCount={checkedIds.length}
          totalCount={visibleCategories.length}
          onToggleSelectAll={() => setSelectedIds(allChecked ? [] : visibleCategories.map(({ id }) => id))}
          onClear={() => setSelectedIds([])}
          label="个分类"
          onDelete={() => setDeleteRequest({
            ids: checkedIds,
            title: "批量删除分类",
            message: `确定删除选中的 ${checkedIds.length} 个分类吗？此操作不可恢复。`,
          })}
        />
      )}
      <CategoryModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSubmit={saveCategory}
        initialData={editingCategory}
      />
      <ConfirmModal
        isOpen={Boolean(deleteRequest)}
        onClose={() => { if (!isDeleting) setDeleteRequest(undefined); }}
        onConfirm={deleteCategories}
        message={deleteRequest?.message}
        title={deleteRequest?.title}
        confirmLabel={isDeleting ? "删除中…" : "确认删除"}
        confirmDisabled={isDeleting}
        closeOnConfirm={false}
        variant="danger"
      />
    </div>
  );
}
