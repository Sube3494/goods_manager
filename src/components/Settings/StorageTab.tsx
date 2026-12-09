"use client";

import { Database, HardDrive, ImageUp, Info, Loader2, ShieldCheck, Zap } from "lucide-react";
import { cn } from "@/lib/utils";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { Switch } from "@/components/ui/Switch";

interface StorageTabProps {
  storageType: "local" | "minio";
  setStorageType: (val: "local" | "minio") => void;
  uploadConflictStrategy: "overwrite" | "rename" | "skip";
  setUploadConflictStrategy: (val: "overwrite" | "rename" | "skip") => void;
  minioEndpoint: string;
  setMinioEndpoint: (val: string) => void;
  minioPort: number | "";
  setMinioPort: (val: number | "") => void;
  minioAccessKey: string;
  setMinioAccessKey: (val: string) => void;
  minioSecretKey: string;
  setMinioSecretKey: (val: string) => void;
  minioBucket: string;
  setMinioBucket: (val: string) => void;
  minioUseSSL: boolean;
  setMinioUseSSL: (val: boolean) => void;
  minioPublicUrl: string;
  setMinioPublicUrl: (val: string) => void;
  testConnection: () => Promise<void>;
  isTesting: boolean;
  backfillGalleryThumbnails: () => Promise<void>;
  isBackfillingThumbnails: boolean;
  thumbnailBackfillRemaining: number | null;
  saveSettings: (newSettings: Record<string, unknown>, options?: { silent?: boolean }) => Promise<void>;
}

export function StorageTab({
  storageType,
  setStorageType,
  uploadConflictStrategy,
  setUploadConflictStrategy,
  minioEndpoint,
  setMinioEndpoint,
  minioPort,
  setMinioPort,
  minioAccessKey,
  setMinioAccessKey,
  minioSecretKey,
  setMinioSecretKey,
  minioBucket,
  setMinioBucket,
  minioUseSSL,
  setMinioUseSSL,
  minioPublicUrl,
  setMinioPublicUrl,
  testConnection,
  isTesting,
  backfillGalleryThumbnails,
  isBackfillingThumbnails,
  thumbnailBackfillRemaining,
  saveSettings,
}: StorageTabProps) {
  return (
    <div className="space-y-3.5 sm:space-y-5">
      {/* 1. 存储驱动与文件策略 */}
      <section className="overflow-hidden rounded-[22px] sm:rounded-[28px] border border-black/[0.08] bg-white dark:border-white/[0.08] dark:bg-[#111622]">
        <div className="flex items-center justify-between gap-3 border-b border-black/[0.06] px-4 py-3.5 dark:border-white/[0.07] sm:px-6 sm:py-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-full border border-sky-500/20 bg-sky-500/10 text-sky-600 dark:text-sky-400">
              <Database size={15} />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-black text-foreground">存储驱动与策略</h3>
              <p className="mt-0.5 hidden text-xs text-muted-foreground sm:block">配置商品图片及附件的存储方式与重名处理规则</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => { void testConnection(); }}
            disabled={isTesting || storageType === "local"}
            className="inline-flex h-8.5 sm:h-9 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-foreground px-3.5 sm:px-4 text-xs font-bold text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40 dark:bg-white dark:text-black"
          >
            {isTesting ? <Loader2 size={13} className="animate-spin" /> : <Zap size={13} />}
            测试连接
          </button>
        </div>

        <div className="divide-y divide-black/[0.06] dark:divide-white/[0.06]">
          {/* 存储驱动 + 同名策略 */}
          <div className="grid grid-cols-1 gap-4 p-4 md:grid-cols-2 sm:gap-5 sm:p-6">
            <div className="space-y-2.5">
              <div>
                <div className="text-sm font-black text-foreground">存储驱动模式</div>
                <div className="mt-0.5 text-xs text-muted-foreground">选择图片和静态附件的持久化方案</div>
              </div>
              <div className="grid grid-cols-2 gap-1 rounded-full border border-black/[0.08] bg-black/[0.03] p-1 dark:border-white/[0.08] dark:bg-white/[0.04] sm:inline-flex">
                {[
                  { id: "local", label: "本地存储" },
                  { id: "minio", label: "MinIO 对象存储" },
                ].map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => {
                      setStorageType(mode.id as "local" | "minio");
                      void saveSettings({ storageType: mode.id });
                    }}
                    className={cn(
                      "h-8 cursor-pointer rounded-full px-4 text-xs font-bold transition-colors",
                      storageType === mode.id
                        ? "bg-foreground text-background shadow-xs dark:bg-white dark:text-black"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2.5">
              <div>
                <div className="text-sm font-black text-foreground">同名文件处理逻辑</div>
                <div className="mt-0.5 text-xs text-muted-foreground">重复文件名上传时的默认系统行为</div>
              </div>
              <CustomSelect
                value={uploadConflictStrategy}
                triggerClassName="h-10 w-full rounded-full border border-black/10 bg-black/[0.02] px-4 text-xs font-bold dark:border-white/12 dark:bg-white/[0.04]"
                onChange={(val) => {
                  setUploadConflictStrategy(val as "overwrite" | "rename" | "skip");
                  void saveSettings({ uploadConflictStrategy: val });
                }}
                options={[
                  { value: "overwrite", label: "直接覆盖" },
                  { value: "rename", label: "自动重命名" },
                  { value: "skip", label: "跳过上传" },
                ]}
              />
            </div>
          </div>

          {/* MinIO 详细参数或本地存储说明 */}
          <div className="p-4 sm:p-6">
            {storageType === "minio" ? (
              <div className="space-y-4">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-emerald-500/20 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                    <ShieldCheck size={14} />
                  </div>
                  <div>
                    <div className="text-sm font-black text-foreground">MinIO 连接参数</div>
                    <div className="text-xs text-muted-foreground">填写对象存储端点、凭证及 Bucket 存储桶名称</div>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <label className="space-y-1.5">
                    <div className="text-xs font-bold text-muted-foreground">服务端点 (Endpoint)</div>
                    <input
                      type="text"
                      value={minioEndpoint}
                      onChange={(e) => {
                        setMinioEndpoint(e.target.value);
                        void saveSettings({ minioEndpoint: e.target.value }, { silent: true });
                      }}
                      placeholder="127.0.0.1 或 s3.example.com"
                      className="h-10 w-full rounded-full border border-black/10 bg-black/[0.02] px-4 text-xs sm:text-sm text-foreground outline-none transition-colors focus:border-sky-500/50 dark:border-white/12 dark:bg-white/[0.04]"
                    />
                  </label>

                  <label className="space-y-1.5">
                    <div className="text-xs font-bold text-muted-foreground">服务端口 (Port)</div>
                    <input
                      type="number"
                      value={minioPort}
                      onChange={(e) => {
                        const val = e.target.value === "" ? "" : Number(e.target.value);
                        setMinioPort(val);
                        void saveSettings({ minioPort: val }, { silent: true });
                      }}
                      placeholder="9000"
                      className="h-10 w-full rounded-full border border-black/10 bg-black/[0.02] px-4 font-mono text-xs sm:text-sm text-foreground no-spinner outline-none transition-colors focus:border-sky-500/50 dark:border-white/12 dark:bg-white/[0.04]"
                    />
                  </label>

                  <label className="space-y-1.5">
                    <div className="text-xs font-bold text-muted-foreground">访问密钥 (Access Key)</div>
                    <input
                      type="text"
                      value={minioAccessKey}
                      onChange={(e) => {
                        setMinioAccessKey(e.target.value);
                        void saveSettings({ minioAccessKey: e.target.value }, { silent: true });
                      }}
                      className="h-10 w-full rounded-full border border-black/10 bg-black/[0.02] px-4 font-mono text-xs sm:text-sm text-foreground outline-none transition-colors focus:border-sky-500/50 dark:border-white/12 dark:bg-white/[0.04]"
                    />
                  </label>

                  <label className="space-y-1.5">
                    <div className="text-xs font-bold text-muted-foreground">密钥凭证 (Secret Key)</div>
                    <input
                      type="password"
                      value={minioSecretKey}
                      onChange={(e) => {
                        setMinioSecretKey(e.target.value);
                        void saveSettings({ minioSecretKey: e.target.value }, { silent: true });
                      }}
                      className="h-10 w-full rounded-full border border-black/10 bg-black/[0.02] px-4 font-mono text-xs sm:text-sm text-foreground outline-none transition-colors focus:border-sky-500/50 dark:border-white/12 dark:bg-white/[0.04]"
                    />
                  </label>

                  <label className="space-y-1.5">
                    <div className="text-xs font-bold text-muted-foreground">存储桶名称 (Bucket)</div>
                    <input
                      type="text"
                      value={minioBucket}
                      onChange={(e) => {
                        setMinioBucket(e.target.value);
                        void saveSettings({ minioBucket: e.target.value }, { silent: true });
                      }}
                      placeholder="goods-bucket"
                      className="h-10 w-full rounded-full border border-black/10 bg-black/[0.02] px-4 text-xs sm:text-sm text-foreground outline-none transition-colors focus:border-sky-500/50 dark:border-white/12 dark:bg-white/[0.04]"
                    />
                  </label>

                  <div className="space-y-1.5">
                    <div className="text-xs font-bold text-muted-foreground">加密连接 (SSL / HTTPS)</div>
                    <div className="flex h-10 items-center justify-between rounded-full border border-black/10 bg-black/[0.02] px-4 dark:border-white/12 dark:bg-white/[0.04]">
                      <span className="text-xs font-semibold text-muted-foreground">
                        {minioUseSSL ? "已启用 HTTPS 加密" : "当前使用 HTTP"}
                      </span>
                      <Switch
                        checked={minioUseSSL}
                        onChange={(val) => {
                          setMinioUseSSL(val);
                          void saveSettings({ minioUseSSL: val });
                        }}
                      />
                    </div>
                  </div>

                  <label className="space-y-1.5 md:col-span-2">
                    <div className="text-xs font-bold text-muted-foreground">公开访问外部基础地址 (Public URL)</div>
                    <input
                      type="text"
                      value={minioPublicUrl}
                      onChange={(e) => {
                        setMinioPublicUrl(e.target.value);
                        void saveSettings({ minioPublicUrl: e.target.value }, { silent: true });
                      }}
                      placeholder="https://cdn.example.com"
                      className="h-10 w-full rounded-full border border-black/10 bg-black/[0.02] px-4 text-xs sm:text-sm text-foreground outline-none transition-colors focus:border-sky-500/50 dark:border-white/12 dark:bg-white/[0.04]"
                    />
                  </label>
                </div>
              </div>
            ) : (
              <div className="flex items-start gap-3 rounded-2xl border border-dashed border-black/12 bg-black/[0.015] px-4 py-3.5 dark:border-white/12 dark:bg-white/[0.02]">
                <HardDrive size={16} className="mt-0.5 shrink-0 text-sky-500" />
                <div>
                  <div className="text-sm font-black text-foreground">本地文件存储模式</div>
                  <div className="mt-0.5 text-xs text-muted-foreground">
                    当前图片与静态附件直接存储在本地服务器磁盘目录中，无需配置第三方对象存储服务。
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 2. 历史缩略图补齐 */}
      <section className="overflow-hidden rounded-[22px] sm:rounded-[28px] border border-black/[0.08] bg-white dark:border-white/[0.08] dark:bg-[#111622]">
        <div className="flex flex-col gap-3.5 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div className="flex items-start gap-3 min-w-0">
            <div className="mt-0.5 flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-full border border-teal-500/20 bg-teal-500/10 text-teal-600 dark:text-teal-400">
              <ImageUp size={15} />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm sm:text-base font-black text-foreground">历史缩略图补齐</h3>
                <span className="inline-flex items-center gap-1 rounded-full border border-black/[0.08] bg-black/[0.03] px-2.5 py-0.5 font-mono text-[11px] font-bold tabular-nums text-muted-foreground dark:border-white/[0.08] dark:bg-white/[0.05]">
                  {thumbnailBackfillRemaining === null ? (
                    <>
                      <Info size={11} />
                      统计中...
                    </>
                  ) : (
                    `待补 ${thumbnailBackfillRemaining} 张`
                  )}
                </span>
              </div>
              <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                为历史上传的原图补生成轻量缩略图，显著缩短实物相册首屏加载耗时。
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => { void backfillGalleryThumbnails(); }}
            disabled={isBackfillingThumbnails}
            className="inline-flex h-9 w-full shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-foreground px-4 text-xs font-bold text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45 dark:bg-white dark:text-black sm:w-auto"
          >
            {isBackfillingThumbnails ? <Loader2 size={13} className="animate-spin" /> : <ImageUp size={13} />}
            一键补齐
          </button>
        </div>
      </section>
    </div>
  );
}
