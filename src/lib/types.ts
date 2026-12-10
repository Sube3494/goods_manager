export interface Supplier {
  id: string;
  code?: string;
  name: string;
  contact: string;
  phone: string;
  email: string;
  address: string;
  workspaceId?: string;
  _count?: {
    products: number;
  };
  createdAt?: string;
  updatedAt?: string;
}

export interface SupplierSummary {
  id: string;
  name: string;
}

export interface AddressItem {
  id: string;
  label: string;
  address: string;
  detailAddress?: string;
  contactName?: string;
  contactPhone?: string;
  isDefault: boolean;
  disabled?: boolean;
  isDisabled?: boolean;
  serviceFeeRate?: number;
  longitude?: number;
  latitude?: number;
  libraryId?: string;
}

export interface BrushShopItem {
  id: string;
  name: string;
  platform?: string;
  isDefault?: boolean;
  serviceFeeRate?: number;
}

export interface User {
  id: string;
  name?: string | null;
  email: string;
  shippingAddresses?: AddressItem[];
  shippingAddress?: string | null;
  brushShops?: BrushShopItem[];
  brushCommissionBoostEnabled?: boolean;
  role: string;
  status: string;
}

export interface Product {
  id: string;
  sku?: string;
  jdSkuId?: string;
  jdSkuIds?: string[];
  meituanSkuId?: string;
  meituanSkuIds?: string[];
  taobaoSkuId?: string;
  doudianSkuId?: string;
  name: string;
  productId?: string | null;
  sourceProductId?: string | null;
  categoryId: string;
  category?: Category;
  costPrice: number;
  stock: number;
  image?: string;
  isPublic?: boolean;
  isDiscontinued?: boolean;
  isShopOnly?: boolean;
  specs?: Record<string, string>;
  remark?: string;
  supplierId?: string;
  supplier?: SupplierSummary;
  workspaceId?: string;
  gallery?: GalleryItem[];
  assignedShopIds?: string[];
  createdAt?: string;
  updatedAt?: string;
  sourceType?: "product" | "shopProduct";
  shopProductId?: string;
  shopId?: string;
  shopName?: string;
  isStandaloneShopProduct?: boolean;
  isShelfLife?: boolean;
  shelfLifeDays?: number | null;
  libraryId?: string | null;
  isBundle?: boolean;
  bundleItems?: BundleSubItem[];
}

export interface BundleSubItem {
  id: string;
  name: string;
  sku?: string | null;
  image?: string | null;
  quantity: number;
  shopProductId?: string;
  productId?: string;
}

export interface Shop {
  id: string;
  name: string;
  address?: string | null;
  dedupeKey?: string | null;
  province?: string | null;
  city?: string | null;
  externalId?: string | null;
  isSource?: boolean;
  libraryId?: string | null;
  library?: {
    id: string;
    name: string;
  } | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface ShopCatalogItem {
  id: string;
  sourceProductId?: string | null;
  productId?: string | null;
  sku?: string | null;
  jdSkuId?: string | null;
  jdSkuIds?: string[];
  meituanSkuId?: string | null;
  meituanSkuIds?: string[];
  shopMeituanSkuId?: string | null;
  shopMeituanSkuIds?: string[];
  taobaoSkuId?: string | null;
  doudianSkuId?: string | null;
  name: string;
  productName?: string | null;
  image?: string | null;
  categoryId?: string | null;
  categoryName?: string | null;
  supplierId?: string | null;
  supplier?: SupplierSummary | null;
  costPrice?: number | null;
  stock?: number | null;
  shopId?: string | null;
  shopName?: string | null;
  isPublic?: boolean;
  isDiscontinued?: boolean;
  isBundle?: boolean;
  bundleItems?: BundleSubItem[];
  remark?: string | null;
  specs?: Record<string, string> | null;
  isShelfLife?: boolean;
  shelfLifeDays?: number | null;
  sortNumber?: number | null;
  sortGroupName?: string | null;
  sortCategoryName?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface AutoPickDelivery {
  logisticName?: string;
  sendFee?: number;
  pickupTime?: string;
  track?: string;
  riderName?: string;
  riderPhone?: string;
  completedTime?: string;
}

type EstimatedPurchaseCost = { unitCost: number; feeLabel: string };

export interface AutoPickOrderItem {
  id?: string;
  orderId?: string;
  productName: string;
  productNo?: string | null;
  platformSkuId?: string | null;
  quantity: number;
  thumb?: string | null;
  platformImage?: string | null;
  rawPayload?: unknown;
  displayItems?: Array<{
    name: string;
    productId?: string | null;
    shopProductId?: string | null;
    shopName?: string | null;
    sku?: string | null;
    shopProductSku?: string | null;
    image?: string | null;
    quantity: number;
    costPrice?: number | null;
    estimatedPurchaseCost?: EstimatedPurchaseCost;
    stock?: number | null;
    stockShopName?: string | null;
    costSource?: "outbound" | "current";
    sourceId?: string;
    displayType?: "composite" | "accessory";
  }>;
  matchedProduct?: {
    id: string;
    name: string;
    sku?: string | null;
    image?: string | null;
    sourceType: "product" | "shopProduct";
    shopProductId?: string | null;
    productId?: string | null;
    costPrice?: number | null;
    estimatedPurchaseCost?: EstimatedPurchaseCost;
    stock?: number | null;
    stockShopName?: string | null;
    costSource?: "outbound" | "current";
    shopName?: string | null;
    isManual?: boolean;
    orderOnlyReplacement?: boolean;
    quantity?: number;
    isCompositeMatch?: boolean;
    isBundle?: boolean;
    bundleItems?: any[];
    compositeItems?: Array<{
      id?: string;
      productId?: string | null;
      shopProductId?: string | null;
      quantity?: number;
    }>;
    matchMethod?: "id" | "sku" | "manual";
  } | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface AutoPickMatchedProductRef {
  id: string;
  name: string;
  sku?: string | null;
  image?: string | null;
  sourceType: "product" | "shopProduct";
  shopProductId?: string | null;
  shopName?: string | null;
  isManual?: boolean;
  matchMethod?: "id" | "sku" | "manual";
}

export interface AutoPickOrder {
  id: string;
  userId: string;
  sourceId?: string;
  shopId?: string | null;
  deliveryId?: string | null;
  city?: number | null;
  platform: string;
  dailyPlatformSequence: number;
  orderNo: string;
  orderTime: string;
  userAddress: string;
  shopAddress?: string | null;
  rawShopName?: string | null;
  rawShopAddress?: string | null;
  matchedShopId?: string | null;
  matchedShopName?: string | null;
  isMainSystemSelfDelivery?: boolean;
  isPickCompleted?: boolean;
  isPickup?: boolean;
  isOtherPickup?: boolean;
  isDeleted?: boolean;
  isSubscribe?: boolean;
  longitude?: number | null;
  latitude?: number | null;
  status?: string | null;
  deliveryDeadline?: string | null;
  deliveryTimeRange?: string | null;
  distanceKm?: number | null;
  distanceIsLinear: boolean;
  actualPaid: number;
  expectedIncome?: number | null;
  platformCommission: number;
  brushCommission?: number | null;
  delivery?: AutoPickDelivery | null;
  customerName?: string | null;
  customerPhone?: string | null;
  customerMaskedPhone?: string | null;
  customerPhoneExtension?: string | null;
  customerType?: "new" | "returning" | null;
  customerPhoneTail?: string | null;
  customerRemark?: string | null;
  adminRemark?: string | null;
  items: AutoPickOrderItem[];
  autoCompleteAt?: string | null;
  completedAt?: string | null;
  autoCompleteJobStatus?: string | null;
  autoCompleteJobError?: string | null;
  autoCompleteJobAttempts?: number | null;
  autoOutboundStatus?: string | null;
  rawPayload?: any;
  isManualOffline?: boolean;
  autoOutboundError?: string | null;
  autoOutboundAttemptedAt?: string | null;
  autoOutboundResolvedAt?: string | null;
  hasOutbound?: boolean;
  outboundOrderId?: string | null;
  serviceFeeRate?: number | null;
  productCost?: number | null;
  refundAmount?: number | null;
  retainedRefundIncome?: number;
  cancelReason?: string | null;
  returnExtraExpense?: number | null;
  cancelledCommissionLoss?: number | null;
  extraExpenses?: Array<{
    id: string;
    name: string;
    amount: number;
    type?: "expense" | "income";
    createdAt?: string;
  }> | null;
  totalExtraExpense?: number | null;
  outboundReturnDetails?: Array<{
    id: string;
    createdAt: string;
    reason: string;
    refundAmount: number;
    extraExpense: number;
    returnedCost: number;
    items: Array<{
      outboundOrderItemId: string;
      quantity: number;
      name?: string | null;
    }>;
  }> | null;
  outboundMeta?: {
    isFullyReturned?: boolean;
    totalRefundAmount?: number;
    totalReturnExtraExpense?: number;
    returnedProductCost?: number;
  } | null;
  productCostBreakdown?: Array<{
    outboundOrderItemId?: string | null;
    productId?: string | null;
    name: string;
    quantity: number;
    unitCost: number;
    totalCost: number;
    costComposition?: { baseUnitCost: number; additionalFee: number; feeLabel: string };
    shopProductId?: string | null;
    batches?: Array<{
      purchaseOrderItemId: string;
      purchaseOrderId: string | null;
      quantity: number;
      unitCost: number;
      purchaseCostPrice?: number | null;
    }>;
    availableBatches?: Array<{
      purchaseOrderItemId: string;
      purchaseOrderId: string | null;
      quantity: number;
      remainingQuantity: number;
      costPrice: number;
      date: string | null;
      feeLabel?: string;
    }>;
  }> | null;
  pureProfit?: number | null;
  queuedSelfDelivery?: unknown;
  productCostStatus?: "ready" | "pending-outbound" | "pending-backfill";
  missingCostItemCount?: number | null;
  firstMissingCostShopProductId?: string | null;
  firstMissingCostPurchaseOrderId?: string | null;
  firstMissingCostPurchaseOrderItemId?: string | null;
  lastSyncedAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
  detailLoaded?: boolean;
  detailLoading?: boolean;
}

export interface OrderExtraExpense {
  id: string;
  name: string;
  amount: number; // 单位：分 (cents)
  createdAt?: string;
}

export interface AutoPickApiKey {
  id: string;
  label: string;
  keyPrefix: string;
  lastUsedAt?: string | null;
  revokedAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface MaiyatianCookieAccount {
  id: string;
  name: string;
  cookie: string;
  enabled: boolean;
  lastTestedAt?: string;
  lastTestStatus?: "success" | "error";
  lastTestMessage?: string;
  shopCount?: number;
}

export interface AutoPickIntegrationConfig {
  pluginBaseUrl: string;
  inboundApiKey: string;
  maiyatianCookie: string;
  maiyatianCookies?: MaiyatianCookieAccount[];
  maiyatianShopMappings: AutoPickMaiyatianShopMapping[];
  selfDeliveryTiming: AutoPickSelfDeliveryTimingConfig;
  defaultBrushCommission: number;
}

export interface AutoPickSelfDeliveryTimingConfig {
  pickupMinutes: number;
  minutesPerKm: number;
  riderUpstairsMinutes: number;
  deadlineLeadMinutes: number;
}

export interface AutoPickMaiyatianShop {
  id: string;
  name: string;
  address: string;
  phone?: string | null;
  cityCode?: string | null;
  cityName?: string | null;
  accountId?: string | null;
  accountName?: string | null;
}

export interface AutoPickMaiyatianShopMapping {
  maiyatianShopId: string;
  maiyatianShopName: string;
  maiyatianShopAddress: string;
  localShopName: string;
  cityCode?: string | null;
  cityName?: string | null;
  libraryId?: string | null;
  libraryName?: string | null;
  brushCommission?: number | null;
  selfDeliveryTiming?: AutoPickSelfDeliveryTimingConfig | null;
  accountId?: string | null;
  accountName?: string | null;
}

export type TTLockRegion = "cn" | "global";

export interface TTLockIntegrationConfig {
  region: TTLockRegion;
  clientId: string;
  clientSecret: string;
  username: string;
  passwordMd5: string;
  accessToken: string;
  refreshToken: string;
  accessTokenExpiresAt?: string | null;
  refreshTokenExpiresAt?: string | null;
  ttlockUserId?: number | null;
  defaultLockId?: number | null;
  lastAuthorizedAt?: string | null;
  lastTokenError?: string | null;
}

export interface TTLockIntegrationConfigPublic {
  region: TTLockRegion;
  clientId: string;
  clientSecret: string;
  usesSystemCredentials?: boolean;
  username: string;
  hasPassword: boolean;
  linked: boolean;
  accessTokenExpiresAt?: string | null;
  refreshTokenExpiresAt?: string | null;
  ttlockUserId?: number | null;
  defaultLockId?: number | null;
  lastAuthorizedAt?: string | null;
  lastTokenError?: string | null;
}

export interface TTLockLockSummary {
  lockId: number;
  lockName: string;
  lockAlias?: string | null;
  lockMac?: string | null;
  electricQuantity?: number | null;
  hasGateway?: boolean | null;
  isOnline?: boolean | null;
  groupId?: number | null;
  groupName?: string | null;
  featureValue?: string | null;
  date?: number | null;
  scanUnlockToken?: string;
}

export interface TTLockLockDetail extends TTLockLockSummary {
  noKeyPwd?: string | null;
  timezoneRawOffset?: number | null;
  modelNum?: string | null;
  hardwareRevision?: string | null;
  firmwareRevision?: string | null;
  autoLockTime?: number | null;
  lockSound?: number | null;
  soundVolume?: number | null;
  privacyLock?: number | null;
  passageMode?: number | null;
  passageModeAutoUnlock?: number | null;
  tamperAlert?: number | null;
  resetButton?: number | null;
  openDirection?: number | null;
  keyboardPwdVersion?: number | null;
  specialValue?: number | null;
}

export interface BrushProduct {
  id: string;
  userId?: string;
  productId: string;
  shopId?: string | null;
  shopName?: string | null;
  isActive?: boolean;
  brushKeyword?: string;
  product: Product;
  createdAt?: string;
  updatedAt?: string;
}

export type PurchaseStatus = "Confirmed" | "Shipped" | "Received" | "Ordered";

export interface TrackingInfo {
  courier: string;
  number: string;
  waybillImage?: string;
  waybillImages?: string[];
}

export interface PurchaseOrder {
  id: string;
  type?: string;
  status: PurchaseStatus;
  totalAmount: number;
  date: string;
  supplierId?: string;
  items: PurchaseOrderItem[];
  shippingFees: number;
  extraFees: number;
  discountAmount?: number;
  workspaceId?: string;
  paymentVouchers?: string[];
  trackingData?: TrackingInfo[];
  shippingAddress?: string;
  shopName?: string;
  note?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ProductBatch {
  id: string;
  productId: string | null;
  shopProductId?: string | null;
  batchNo?: string | null;
  productionDate?: string | Date | null;
  expirationDate: string | Date;
  quantity: number;
  remainingStock: number;
  purchaseOrderItemId?: string | null;
  remark?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface PurchaseOrderItem {
  id?: string;
  purchaseOrderId?: string;
  productId?: string | null;
  shopProductId?: string;
  product?: Product;
  shopProduct?: ShopCatalogItem;
  image?: string;
  supplierId?: string;
  supplier?: Supplier;
  quantity: number;
  remainingQuantity?: number;
  costPrice: number;
  batches?: ProductBatch[];
}

export interface PurchaseOrderItemWithOrder extends PurchaseOrderItem {
  purchaseOrder: PurchaseOrder;
}

export interface Category {
  id: string;
  name: string;
  count: number;
  description?: string;
  workspaceId?: string;
  products?: Product[];
}

export interface GalleryItem {
  id: string;
  url: string;
  thumbnailUrl?: string | null;
  productId: string;
  product?: Product;
  purchaseOrderId?: string;
  uploadDate: string;
  tags: string[];
  isPublic?: boolean;
  type?: "image" | "video";
  workspaceId?: string;
  sortOrder?: number;
  createdAt?: string;
}

export interface GalleryGroupSummary {
  productId: string;
  product: Product;
  coverItem: GalleryItem | null;
  totalCount: number;
  imageCount: number;
  videoCount: number;
  tags?: string[];
}

export interface RecentInboundItem {
  id: string;
  productId: string;
  product: {
    id: string;
    name: string;
    sku?: string;
    image?: string;
  };
  supplier?: {
    id: string;
    name: string;
  };
  quantity: number;
  costPrice: number;
  purchaseOrder: {
    id: string;
    type?: string;
    date: string;
    status: string;
    shopName?: string;
    note?: string;
  };
  subtotal: number;
}

export interface StatsData {
  shopCount?: number;
  productCount: number;
  totalStock: number;
  lowStockCount: number;
  totalValue: number;
  recentInboundItems: RecentInboundItem[];
  pendingInboundCount: number;
  pendingInboundAmount?: number;
  recentPurchases?: PurchaseOrder[];
  rangeStart?: string;
  rangeEnd?: string;
  rangeDays?: number;
  purchaseAmount?: number;
  outboundAmount?: number;
  purchaseOrderCount?: number;
  outboundOrderCount?: number;
  activeShopCount?: number;
  zeroCostProductCount?: number;
  zeroStockProductCount?: number;
  duplicateSourceProductCount?: number;
  trend?: DashboardTrendPoint[];
  shopBreakdown?: DashboardShopBreakdown[];
  alerts?: DashboardAlertItem[];
  userPaid?: number;
  platformCommission?: number;
  companyCommission?: number;
  deliveryExpense?: number;
  productCost?: number;
  promotionExpense?: number;
  brushExpense?: number;
  operatingExpense?: number;
  otherExpense?: number;
  netProfit?: number;
  platformMatrix?: DashboardPlatformMatrix;
  businessTrend?: DashboardBusinessTrendPoint[];
  platformBusinessTrend?: Record<string, DashboardBusinessTrendPoint[]>;
  orderTimeDistribution?: import("./orderTimeAnalysis").OrderTimeBucket[];
  orderTimeBrushWithoutTime?: number;
  customerAnalysis?: DashboardCustomerAnalysis;
  productSales?: DashboardProductSales;
}

export interface DashboardProductSalesItem {
  shopProductId?: string | null;
  shopName: string;
  productName: string;
  sku?: string | null;
  image?: string | null;
  quantity: number;
  orderCount: number;
  stock: number | null;
  platformQuantities: Record<string, number>;
  orders: DashboardProductSalesOrder[];
}

export interface DashboardProductSalesOrder {
  id: string;
  orderNo: string;
  date: string;
  platform: string;
  shopName: string;
  status?: string | null;
  quantity: number;
  actualPaid: number;
}

export interface DashboardProductSales {
  totalQuantity: number;
  productCount: number;
  items: DashboardProductSalesItem[];
  daily: Array<{ date: string; label: string; quantity: number }>;
}

export interface DashboardTrendPoint {
  date: string;
  label: string;
  purchaseAmount: number;
  outboundAmount: number;
  purchaseCount: number;
  outboundCount: number;
}

export interface DashboardShopBreakdown {
  shopId: string;
  shopName: string;
  skuCount: number;
  stock: number;
  lowStockCount: number;
  value: number;
}

export interface DashboardAlertItem {
  key: string;
  label: string;
  value: number;
  tone: "danger" | "warning" | "info";
  hint: string;
  href?: string;
}

export interface DashboardPlatformMatrixCell {
  platform: string;
  trueOrderCount: number;
  brushOrderCount: number;
  totalCount: number;
}

export interface DashboardPlatformMatrix {
  columns: DashboardPlatformMatrixCell[];
  trueOrderTotal: number;
  brushOrderTotal: number;
  grandTotal: number;
}

export interface DashboardBusinessTrendPoint {
  date: string;
  label: string;
  userPaid?: number;
  netProfit: number;
  pureProfit?: number;
  platformPureProfit?: Record<string, number>;
  shopPureProfit?: Record<string, number>;
  platformOrderCount?: Record<string, number>;
  promotionExpense?: number;
  orderCount: number;
  cumulativeOrderCount: number;
  trueOrderCount: number;
  brushOrderCount: number;
  productCost: number;
  brushExpense: number;
  operatingExpense?: number;
}

export interface DashboardCustomerTrendPoint {
  date: string;
  label: string;
  newCustomerOrders: number;
  returningCustomerOrders: number;
  unknownCustomerOrders: number;
}

export interface DashboardCustomerTopProduct {
  productName: string;
  sku?: string | null;
  image?: string | null;
  quantity: number;
  orderCount: number;
}

export interface DashboardCustomerAnalysis {
  totalKnownOrders: number;
  newCustomerOrders: number;
  returningCustomerOrders: number;
  unknownCustomerOrders: number;
  newRate: number;
  returningRate: number;
  daily: DashboardCustomerTrendPoint[];
  returningCustomerTopProducts: DashboardCustomerTopProduct[];
  newCustomerAmount?: number;
  returningCustomerAmount?: number;
  newCustomerAvgOrderValue?: number;
  returningCustomerAvgOrderValue?: number;
  returningCustomerAvgQuantity?: number;
}

export type BrushStatus = "Draft" | "Completed";

export interface BrushOrderItem {
  id?: string;
  brushOrderId?: string;
  productId: string;
  product?: Product;
  quantity: number;
}

export interface BrushOrder {
  id: string;
  date: Date | string;
  type: string;
  status: BrushStatus | string;
  shopName?: string;
  paymentAmount: number;
  receivedAmount: number;
  commission: number;
  note?: string;
  platformOrderId?: string;
  items: BrushOrderItem[];
  workspaceId?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface OutboundCostSnapshotBatch {
  purchaseOrderItemId: string;
  quantity: number;
  unitCost: number;
  totalCost: number;
}

export interface OutboundCostSnapshot {
  quantity: number;
  totalCost: number;
  averageUnitCost: number;
  batches: OutboundCostSnapshotBatch[];
}

export interface OutboundOrderItem {
  id?: string;
  outboundOrderId?: string;
  productId?: string | null;
  shopProductId?: string;
  product?: Product;
  shopProduct?: ShopCatalogItem;
  quantity: number;
  price: number;
  costSnapshot?: OutboundCostSnapshot | null;
  batchAllocations?: Array<{
    purchaseOrderItemId: string;
    quantity: number;
  }>;
}

export interface OutboundOrder {
  id: string;
  type: string;
  shopId?: string | null;
  shopName?: string | null;
  status?: string;
  date: string | Date;
  note?: string;
  totalAmount?: number;
  items: OutboundOrderItem[];
  workspaceId?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface BrushOrderPlan {
  id: string;
  userId: string;
  title: string;
  shopName?: string;
  date: string;
  status: string;
  note?: string;
  items: BrushOrderPlanItem[];
  createdAt?: string;
  updatedAt?: string;
}

export interface BrushOrderPlanItem {
  id?: string;
  planId?: string;
  productId?: string;
  productName?: string;
  product?: Product;
  quantity: number;
  searchKeyword: string;
  platform?: string;
  note?: string;
  principal?: number;
  done: boolean;
  orderGroup?: number | null;
  sortOrder?: number;
}

export interface SettlementItem {
  id: string;
  platformName: string;
  shopName: string | null;
  serviceFeeRate?: number;
  received: number;
  brushing: number;
  receivedToCard: number;
  net: number;
}

export interface Settlement {
  id: string;
  date: string | Date;
  totalNet: number;
  serviceFeeRate: number;
  serviceFee: number;
  totalAlreadyReceived: number;
  finalBalance: number;
  note: string | null;
  shopName: string | null;
  items: SettlementItem[];
  createdAt: string;
}
