"use client";

import { useState, useEffect, useCallback } from "react";
import { Plus, Search, Truck, X } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { SupplierModal } from "@/components/Suppliers/SupplierModal";
import { ConfirmModal } from "@/components/ui/ConfirmModal";
import { ActionBar } from "@/components/ui/ActionBar";
import { Button } from "@/components/ui/button";
import { ManagementListRow } from "@/components/ui/ManagementListRow";
import { useUser } from "@/hooks/useUser";
import { hasPermission, type SessionUser } from "@/lib/permissions";
import { pinyinMatch } from "@/lib/pinyin";
import type { Supplier } from "@/lib/types";
import { cn } from "@/lib/utils";

function supplierCode(supplier: Supplier) {
  return supplier.code || `SUP__${supplier.id.substring(0, 4)}`;
}

export default function SuppliersPage() {
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [confirmConfig, setConfirmConfig] = useState<{
    isOpen: boolean;
    onConfirm: () => void;
    message: string;
    title?: string;
    variant?: "danger" | "warning";
  }>({
    isOpen: false,
    onConfirm: () => {},
    message: "",
  });
  
  const { showToast } = useToast();
  const { user } = useUser();
  const canManage = hasPermission(user as SessionUser | null, "supplier:manage");

  const fetchSuppliers = useCallback(async () => {
    setIsLoading(true);
    setLoadFailed(false);
    try {
      const res = await fetch("/api/suppliers");
      if (!res.ok) throw new Error("Failed to fetch suppliers");
      setSuppliers(await res.json());
    } catch {
      setLoadFailed(true);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSuppliers();
  }, [fetchSuppliers]);

  const handleOpenCreate = () => {
    setEditingSupplier(null);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (supplier: Supplier) => {
    setEditingSupplier(supplier);
    setIsModalOpen(true);
  };

  const handleSubmit = async (data: Omit<Supplier, "id"> & { id?: string }) => {
    try {
      const isEdit = !!editingSupplier;
      const url = isEdit ? `/api/suppliers/${editingSupplier.id}` : "/api/suppliers";
      const method = isEdit ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });

      if (res.ok) {
        fetchSuppliers();
        showToast(isEdit ? "供应商已更新" : "供应商已创建", "success");
        setIsModalOpen(false);
      } else {
        showToast("操作失败", "error");
      }
    } catch (error) {
      console.error("Supplier submit failed:", error);
      showToast("网络错误", "error");
    }
  };

  const handleDelete = async (id: string, name: string) => {
    setConfirmConfig({
      isOpen: true,
      title: "删除供应商",
      message: `确定要删除供应商 "${name}" 吗？此操作不可逆，将影响已关联的商品数据。`,
      variant: "danger",
      onConfirm: async () => {
        try {
          const res = await fetch(`/api/suppliers/${id}`, { method: "DELETE" });
          if (res.ok) {
            fetchSuppliers();
            setSelectedIds((current) => current.filter((selectedId) => selectedId !== id));
            showToast("供应商已删除", "success");
          } else {
            const data = await res.json();
            showToast(data.error || "删除失败", "error");
          }
        } catch (error) {
          console.error("Delete supplier failed:", error);
          showToast("网络错误", "error");
        }
      }
    });
  };

  function updateSearch(value: string) {
    setSearchQuery(value);
    setSelectedIds([]);
  }

  const query = searchQuery.trim();
  const filteredSuppliers = suppliers.filter((supplier) =>
    pinyinMatch(supplier.name, query) ||
    pinyinMatch(supplier.contact, query) ||
    supplierCode(supplier).toLowerCase().includes(query.toLowerCase()),
  );
  const selectedSet = new Set(selectedIds);
  const checkedIds = filteredSuppliers.filter(({ id }) => selectedSet.has(id)).map(({ id }) => id);

  return (
    <div className={cn("space-y-5 sm:space-y-6", checkedIds.length > 0 && "pb-16")}>
      <header className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-4xl">供应商管理</h1>
          <p className="mt-2 hidden text-lg text-muted-foreground md:block">管理供应商资料与联系信息。</p>
        </div>
        {canManage && (
          <Button
            type="button"
            size="lg"
            onClick={handleOpenCreate}
            className="gap-2 rounded-full px-4 text-xs font-bold shadow-lg shadow-primary/25 hover:-translate-y-0.5 hover:shadow-primary/40 md:h-10 md:px-6 md:text-sm"
          >
            <Plus aria-hidden="true" />
            新建供应商
          </Button>
        )}
      </header>

      <div className="space-y-3">
        <div className="flex h-10 items-center gap-3 rounded-full border border-border bg-white px-4 transition-colors focus-within:ring-2 focus-within:ring-primary/20 sm:h-11 sm:px-5 dark:border-white/10 dark:bg-white/5 dark:hover:bg-white/10">
          <Search size={18} className="shrink-0 text-muted-foreground" aria-hidden="true" />
          <input
            type="text"
            aria-label="搜索供应商"
            placeholder="搜索名称、编号或联系人…"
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
        <p role="status" className="px-1 text-xs text-muted-foreground tabular-nums">
          {isLoading ? "加载中…" : loadFailed ? "加载失败" : `${query ? "找到" : "共"} ${filteredSuppliers.length} 个供应商`}
        </p>
      </div>

      <section aria-label="供应商列表" aria-busy={isLoading}>
        {isLoading ? (
          <div aria-hidden="true" className="space-y-2.5">
            {Array.from({ length: 5 }, (_, index) => (
              <div key={index} className="glass-card h-16 rounded-2xl border border-border motion-safe:animate-pulse" />
            ))}
          </div>
        ) : loadFailed || filteredSuppliers.length === 0 ? (
          <div className="flex min-h-60 flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-border px-4 py-8 text-center">
            <div className="mb-1 grid size-12 place-items-center rounded-2xl bg-blue-500/10 text-blue-600 dark:text-blue-400">
              <Truck aria-hidden="true" size={22} />
            </div>
            <p className="font-bold text-foreground">
              {loadFailed ? "供应商加载失败" : query ? "没有匹配的供应商" : "还没有供应商"}
            </p>
            {loadFailed ? (
              <Button type="button" variant="outline" className="rounded-full px-4" onClick={fetchSuppliers}>重试</Button>
            ) : query ? (
              <Button type="button" variant="outline" className="rounded-full px-4" onClick={() => updateSearch("")}>清除搜索</Button>
            ) : canManage && (
              <Button type="button" variant="outline" className="rounded-full px-4" onClick={handleOpenCreate}>新建供应商</Button>
            )}
          </div>
        ) : (
          <ul className="space-y-2.5">
            {filteredSuppliers.map((supplier) => (
              <ManagementListRow
                key={supplier.id}
                label="供应商"
                name={supplier.name}
                icon={<Truck size={17} />}
                productCount={supplier._count?.products ?? 0}
                details={
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 text-xs text-muted-foreground">
                    <span className="font-mono wrap-anywhere tabular-nums">{supplierCode(supplier)}</span>
                    {supplier.contact && <span className="wrap-anywhere">{supplier.contact}</span>}
                  </div>
                }
                actions={canManage ? {
                  selected: selectedSet.has(supplier.id),
                  onSelect: () => setSelectedIds((current) =>
                    current.includes(supplier.id)
                      ? current.filter((id) => id !== supplier.id)
                      : [...current, supplier.id],
                  ),
                  onEdit: () => handleOpenEdit(supplier),
                  onDelete: () => handleDelete(supplier.id, supplier.name),
                } : undefined}
              />
            ))}
          </ul>
        )}
      </section>

      <SupplierModal
        key={editingSupplier?.id || 'create'}
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSubmit={handleSubmit}
        initialData={editingSupplier}
      />

      <ConfirmModal 
        isOpen={confirmConfig.isOpen}
        onClose={() => setConfirmConfig(prev => ({ ...prev, isOpen: false }))}
        onConfirm={confirmConfig.onConfirm}
        message={confirmConfig.message}
        title={confirmConfig.title}
        variant={confirmConfig.variant}
        confirmLabel="确认执行"
      />

      <ActionBar 
        selectedCount={canManage && !isLoading && !loadFailed ? checkedIds.length : 0}
        totalCount={filteredSuppliers.length}
        onToggleSelectAll={() => {
          if (checkedIds.length === filteredSuppliers.length) {
            setSelectedIds([]);
          } else {
            setSelectedIds(filteredSuppliers.map(s => s.id));
          }
        }}
        onClear={() => setSelectedIds([])}
        label="个供应商"
        onDelete={canManage ? () => {
          setConfirmConfig({
            isOpen: true,
            title: "批量删除供应商",
            message: `确定要删除选中的 ${checkedIds.length} 个供应商吗？此操作不可恢复。`,
            variant: "danger",
            onConfirm: async () => {
              try {
                const res = await fetch(`/api/suppliers/${checkedIds.join(",")}`, {
                  method: "DELETE",
                });
                if (res.ok) {
                  showToast("所选供应商已删除", "success");
                  setSelectedIds([]);
                  fetchSuppliers();
                } else {
                  const data = await res.json();
                  showToast(data.error || "删除失败", "error");
                }
              } catch {
                showToast("网络请求失败", "error");
              }
            },
          });
        } : undefined}
      />
    </div>
  );
}
