import type { AppRole } from "@/lib/marketplace/config";
const RANK: Record<AppRole, number> = {
  customer: 1, seller: 2, support_agent: 3, logistics_manager: 3, admin: 4, super_admin: 5,
};
export function hasMinRole(roles: AppRole[], min: AppRole): boolean {
  return Math.max(0, ...roles.map((r) => RANK[r] || 0)) >= RANK[min];
}
export function canManageLogistics(roles: AppRole[]): boolean {
  return hasMinRole(roles, "logistics_manager") || hasMinRole(roles, "admin");
}
