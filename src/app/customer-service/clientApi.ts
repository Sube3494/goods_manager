export async function customerServiceApi<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api/customer-service/${path}`, { ...init, cache: "no-store" });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new CustomerServiceError(data.error || "客服请求失败，请稍后重试", response.status);
  return data as T;
}

export function customerServiceMutation<T>(path: string, body: unknown, method = "POST") {
  return customerServiceApi<T>(path, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
}
export class CustomerServiceError extends Error {
  constructor(message: string, public status: number) { super(message); }
}
