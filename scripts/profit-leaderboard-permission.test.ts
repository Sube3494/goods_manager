import assert from "node:assert/strict";
import {
  canAccessAnyMemberOrderTab,
  canAccessMemberOrderTab,
  canViewProfitLeaderboard,
  hasAdminAccess,
  normalizePermissionMap,
  type SessionUser,
} from "../src/lib/permissions";

const member: SessionUser = { id: "member", email: "member@example.test", role: "USER" };
assert.equal(canViewProfitLeaderboard(null), false);
assert.equal(canViewProfitLeaderboard(member), false);
for (const permissions of [
  { "members:read": true }, { "members:manage": true }, { "system:manage": true },
  { "order:manage": true }, { "dashboard:read": true }, { "members:orders": true },
]) {
  assert.equal(canViewProfitLeaderboard({ ...member, permissions }), false);
  assert.equal(canViewProfitLeaderboard({ ...member, roleProfile: { permissions } }), false);
}
const leaderboardKey = "members:orders:leaderboard";
const leaderboardViewer = { ...member, roleProfile: { permissions: { [leaderboardKey]: true } } };
assert.equal(canViewProfitLeaderboard({ ...member, permissions: { [leaderboardKey]: true } }), true);
assert.equal(canViewProfitLeaderboard(leaderboardViewer), true);
assert.equal(hasAdminAccess(leaderboardViewer, "members:read"), true);
assert.equal(canAccessAnyMemberOrderTab(leaderboardViewer), false);
assert.equal(canViewProfitLeaderboard({ ...leaderboardViewer, permissions: { [leaderboardKey]: false } }), false);
assert.equal(canViewProfitLeaderboard({ ...member, permissions: { all: true } }), true);
assert.equal(canViewProfitLeaderboard({ ...member, permissions: { all: true, [leaderboardKey]: false } }), false);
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
  assert.equal(canAccessMemberOrderTab({
    ...viewer, permissions: { [`members:orders:${allowedTab}`]: false },
  }, allowedTab), false);
}
assert.deepEqual(normalizePermissionMap({ "members:orders": true }), {});
assert.equal(canAccessAnyMemberOrderTab({ ...member, permissions: { "members:orders": true } }), false);
assert.equal(canAccessAnyMemberOrderTab({ ...member, permissions: { "members:manage": true } }), false);
console.log("PASS: independent leaderboard and Maiyatian permissions, role grants, revocations and retired grants");
