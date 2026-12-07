import { createContext, useContext, useSyncExternalStore } from "react";

/* ------------------------------------------------------------------ */
/* Phân quyền dashboard STEM TOWN: theo từng tab × từng hành động.      */
/* Bản preview lưu trên trình duyệt (localStorage); khi gắn vào hệ thống */
/* thật thay `load/save` bằng API — phần còn lại giữ nguyên.            */
/* ------------------------------------------------------------------ */

export type ActionKey = "view" | "download" | "import" | "refresh";

export const ACTIONS: { key: ActionKey; label: string; hint: string }[] = [
  { key: "view", label: "Xem", hint: "Thấy tab và số liệu" },
  { key: "download", label: "Tải xuống", hint: "Xuất Excel/CSV, tải template, sao chép bảng" },
  { key: "import", label: "Import dữ liệu", hint: "Nạp file dữ liệu mới vào tab" },
  { key: "refresh", label: "Làm mới / Đồng bộ", hint: "Tải lại và đồng bộ dữ liệu nguồn" },
];

export type ResourceKey = "overview" | "b2c" | "b2b.acceptance" | "b2b.tours" | "cost" | "admin";

export const RESOURCES: { key: ResourceKey; label: string; actions: ActionKey[] }[] = [
  { key: "overview", label: "Tổng quan", actions: ["view", "download", "refresh"] },
  { key: "b2c", label: "B2C - Khách lẻ", actions: ["view", "download", "refresh"] },
  { key: "b2b.acceptance", label: "B2B - Nghiệm thu", actions: ["view", "download", "import", "refresh"] },
  { key: "b2b.tours", label: "B2B - Lịch tour", actions: ["view", "download", "import", "refresh"] },
  { key: "cost", label: "Cấu trúc chi phí", actions: ["view", "download", "import", "refresh"] },
  { key: "admin", label: "Quản trị", actions: ["view"] },
];

export type Perms = Partial<Record<ResourceKey, ActionKey[]>>;

export type RoleKey = "admin" | "bod" | "sales" | "marketing" | "finance" | "viewer";

const all = (r: ResourceKey) => RESOURCES.find((x) => x.key === r)!.actions;
const pick = (keys: ResourceKey[], drop: ActionKey[] = []): Perms =>
  Object.fromEntries(keys.map((k) => [k, all(k).filter((a) => !drop.includes(a))])) as Perms;

export const ROLES: Record<RoleKey, { label: string; desc: string; perms: Perms }> = {
  admin: { label: "Quản trị hệ thống", desc: "Toàn quyền, gồm tab Quản trị", perms: pick(RESOURCES.map((r) => r.key)) },
  bod: { label: "BOD", desc: "Xem và tải mọi tab số liệu, không import", perms: pick(["overview", "b2c", "b2b.acceptance", "b2b.tours", "cost"], ["import"]) },
  sales: { label: "Kinh doanh", desc: "Tổng quan, B2C, B2B; được import B2B", perms: pick(["overview", "b2c", "b2b.acceptance", "b2b.tours"]) },
  marketing: { label: "Marketing", desc: "Tổng quan và B2C", perms: pick(["overview", "b2c"]) },
  finance: { label: "Tài chính / Kế toán", desc: "Tổng quan, B2B nghiệm thu, Cấu trúc chi phí", perms: pick(["overview", "b2b.acceptance", "cost"]) },
  viewer: { label: "Chỉ xem", desc: "Chỉ xem tab Tổng quan", perms: { overview: ["view"] } },
};

export type AccessUser = {
  id: string;
  name: string;
  email: string;
  phone: string;
  dept: string;
  role: RoleKey;
  status: "active" | "locked";
  perms: Perms;
  lastLogin: string;
};

export const DEPTS = ["BOD", "Kinh doanh", "Marketing", "Tài chính / Kế toán", "Công nghệ", "Vận hành", "Khác"];

const clone = (p: Perms): Perms => JSON.parse(JSON.stringify(p));
const samePerms = (a: Perms, b: Perms) =>
  RESOURCES.every((r) => [...(a[r.key] ?? [])].sort().join() === [...(b[r.key] ?? [])].sort().join());
export const isCustom = (u: AccessUser) => !samePerms(u.perms, ROLES[u.role].perms);

const ME = "me";
const SEED: AccessUser[] = [
  { id: ME, name: "Thái Thị Ngọc Tuyền", email: "", phone: "", dept: "Công nghệ", role: "admin", status: "active", perms: clone(ROLES.admin.perms), lastLogin: "" },
  { id: "u-bod", name: "Tài khoản BOD", email: "", phone: "", dept: "BOD", role: "bod", status: "active", perms: clone(ROLES.bod.perms), lastLogin: "" },
  { id: "u-sales", name: "Tài khoản Kinh doanh", email: "", phone: "", dept: "Kinh doanh", role: "sales", status: "active", perms: clone(ROLES.sales.perms), lastLogin: "" },
  { id: "u-mkt", name: "Tài khoản Marketing", email: "", phone: "", dept: "Marketing", role: "marketing", status: "active", perms: clone(ROLES.marketing.perms), lastLogin: "" },
  { id: "u-fin", name: "Tài khoản Kế toán", email: "", phone: "", dept: "Tài chính / Kế toán", role: "finance", status: "active", perms: clone(ROLES.finance.perms), lastLogin: "" },
];

/* ------------------------------ store ------------------------------ */

const KEY = "stemtown-access-v1";
type State = { users: AccessUser[]; actingAs: string | null };

function load(): AccessUser[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const v = JSON.parse(raw) as AccessUser[];
      if (Array.isArray(v) && v.some((u) => u.id === ME)) return v;
    }
  } catch {
    /* localStorage có thể bị chặn */
  }
  return SEED;
}
function save(users: AccessUser[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(users));
  } catch {
    /* bỏ qua */
  }
}

let state: State = { users: load(), actingAs: null };
const listeners = new Set<() => void>();
const set = (next: Partial<State>) => {
  state = { ...state, ...next };
  if (next.users) save(next.users);
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l));
const getState = () => state;

export const accessActions = {
  update(id: string, patch: Partial<AccessUser>) {
    set({ users: state.users.map((u) => (u.id === id ? { ...u, ...patch } : u)) });
  },
  setRole(id: string, role: RoleKey) {
    accessActions.update(id, { role, perms: clone(ROLES[role].perms) });
  },
  resetPerms(id: string) {
    const u = state.users.find((x) => x.id === id);
    if (u) accessActions.update(id, { perms: clone(ROLES[u.role].perms) });
  },
  togglePerm(id: string, res: ResourceKey, act: ActionKey, on: boolean) {
    const u = state.users.find((x) => x.id === id);
    if (!u) return;
    const cur = new Set(u.perms[res] ?? []);
    if (on) {
      cur.add(act);
      if (act !== "view") cur.add("view"); // có quyền khác thì phải xem được
    } else {
      cur.delete(act);
      if (act === "view") cur.clear(); // bỏ quyền xem thì bỏ hết
    }
    accessActions.update(id, { perms: { ...u.perms, [res]: all(res).filter((a) => cur.has(a)) } });
  },
  setColumn(id: string, act: ActionKey, on: boolean) {
    for (const r of RESOURCES) if (r.actions.includes(act)) accessActions.togglePerm(id, r.key, act, on);
  },
  add(user: Omit<AccessUser, "id" | "perms" | "lastLogin">) {
    const id = `u-${Date.now().toString(36)}`;
    set({ users: [...state.users, { ...user, id, perms: clone(ROLES[user.role].perms), lastLogin: "" }] });
    return id;
  },
  remove(id: string) {
    if (id === ME) return;
    set({ users: state.users.filter((u) => u.id !== id), actingAs: state.actingAs === id ? null : state.actingAs });
  },
  actAs(id: string | null) {
    set({ actingAs: id });
  },
  resetAll() {
    set({ users: SEED, actingAs: null });
  },
};

export function useAccess() {
  const s = useSyncExternalStore(subscribe, getState, getState);
  const me = s.users.find((u) => u.id === ME)!;
  const eff = (s.actingAs && s.users.find((u) => u.id === s.actingAs)) || me;
  const can = (res: ResourceKey | string, act: ActionKey) => eff.status === "active" && !!eff.perms[res as ResourceKey]?.includes(act);
  return { users: s.users, me, eff, acting: eff.id !== ME ? eff : null, can };
}

/** Tab/mục đang render — để các nút con (import, xuất…) biết cần kiểm quyền ở đâu. */
export const PermScope = createContext<ResourceKey>("overview");
export function useCan(act: ActionKey) {
  const scope = useContext(PermScope);
  return useAccess().can(scope, act);
}
