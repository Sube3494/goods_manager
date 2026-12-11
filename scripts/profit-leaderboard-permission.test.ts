import assert from "node:assert/strict";
import {
  canAccessAnyMemberOrderTab,
  canAccessMemberOrderTab,
  canViewProfitLeaderboard,
  expandMemberOrderPermissions,
  hasAdminAccess,
  type SessionUser,
} from "../src/lib/permissions";

const member: SessionUser = { id: "member", email: "member@example.test", role: "USER" };
assert.equal(canViewProfitLeaderboard(null), false);
assert.equal(canViewProfitLeaderboard(member), false);
for (const permissions of [
  { "members:read": true }, { "members:manage": true }, { "system:manage": true },
  { "order:manage": true }, { "dashboard:read": true },
]) {
  assert.equal(canViewProfitLeaderboard({ ...member, permissions }), false);
  assert.equal(canViewProfitLeaderboard({ ...member, roleProfile: { permissions } }), false);
}
assert.equal(canViewProfitLeaderboard({ ...member, permissions: { "members:orders": true } }), true);
assert.equal(canViewProfitLeaderboard({ ...member, roleProfile: { permissions: { "members:orders": true } } }), true);
assert.equal(canViewProfitLeaderboard({ ...member, roleProfile: { permissions: { "members:orders": true } }, permissions: { "members:orders": false } }), false);
assert.equal(canViewProfitLeaderboard({ ...member, permissions: { all: true } }), true);
assert.equal(canViewProfitLeaderboard({ ...member, permissions: { all: true, "members:orders": false } }), false);
assert.equal(canViewProfitLeaderboard({ ...member, role: "SUPER_ADMIN" }), true);
const tabs = ["today", "all", "trend"] as const;
for (const allowedTab of tabs) {
  const viewer = { ...member, roleProfile: { permissions: { [`members:orders:${allowedTab}`]: true } } };
  assert.equal(hasAdminAccess(viewer, "members:read"), true);
  assert.equal(canAccessAnyMemberOrderTab(viewer), true);
  assert.equal(canViewProfitLeaderboard(viewer), false);
  for (const tab of tabs) {
    assert.equal(canAccessMemberOrderTab(viewer, tab), tab === allowedTab);
  }
}
const legacyPermissions = { "members:orders": true };
const legacyViewer = { ...member, roleProfile: { permissions: legacyPermissions } };
assert.deepEqual(expandMemberOrderPermissions(legacyPermissions), {
  ...legacyPermissions,
  "members:orders:today": true,
  "members:orders:all": true,
  "members:orders:trend": true,
});
for (const tab of tabs) {
  assert.equal(canAccessMemberOrderTab(legacyViewer, tab), true);
  assert.equal(canAccessMemberOrderTab({
    ...legacyViewer, permissions: { [`members:orders:${tab}`]: false },
  }, tab), false);
}
assert.equal(canAccessAnyMemberOrderTab({
  ...legacyViewer,
  permissions: { "members:orders:today": false, "members:orders:all": false, "members:orders:trend": false },
}), false);
const expandedLegacyViewer = { ...member, roleProfile: { permissions: expandMemberOrderPermissions(legacyPermissions) } };
assert.equal(canAccessAnyMemberOrderTab({
  ...expandedLegacyViewer,
  permissions: { "members:orders": false },
}), false);
assert.equal(canAccessMemberOrderTab({
  ...expandedLegacyViewer,
  permissions: { "members:orders": false, "members:orders:today": true },
}, "today"), true);
console.log("PASS: explicit Maiyatian grants, role grants, revocations, inherited management permissions, full access and super admin");
