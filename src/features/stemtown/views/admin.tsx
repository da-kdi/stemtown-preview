import { Check, Eye, Lock, Plus, RotateCcw, Search, ShieldCheck, Trash2, UserRound, Users } from "lucide-react";
import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  ACTIONS,
  DEPTS,
  RESOURCES,
  ROLES,
  accessActions,
  isCustom,
  useAccess,
  type AccessUser,
  type RoleKey,
} from "@/features/stemtown/lib/access";
import { cn } from "@/lib/utils";

const field = "h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/30";
const initials = (n: string) => n.trim().split(/\s+/).slice(-2).map((w) => w[0]?.toUpperCase() ?? "").join("");

function Label({ t, children }: { t: string; children: React.ReactNode }) {
  return (
    <label className="grid gap-1">
      <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{t}</span>
      {children}
    </label>
  );
}

function Avatar({ name, size = 36 }: { name: string; size?: number }) {
  return (
    <span className="grid shrink-0 place-items-center rounded-full bg-[#1C4C97] font-semibold text-white" style={{ width: size, height: size, fontSize: size * 0.38 }}>
      {initials(name) || <UserRound className="size-4" />}
    </span>
  );
}

function RoleBadge({ role }: { role: RoleKey }) {
  return (
    <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", role === "admin" ? "bg-[#1C4C97] text-white" : "bg-secondary text-foreground")}>
      {ROLES[role].label}
    </span>
  );
}

/** Ma trận quyền: hàng = tab, cột = hành động. Tự lưu khi bấm. */
function PermMatrix({ u, locked }: { u: AccessUser; locked?: boolean }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border bg-secondary/50 text-left text-xs text-muted-foreground">
            <th className="px-3 py-2 font-medium">Tab dashboard</th>
            {ACTIONS.map((a) => {
              const rs = RESOURCES.filter((r) => r.actions.includes(a.key));
              const allOn = rs.every((r) => u.perms[r.key]?.includes(a.key));
              return (
                <th key={a.key} className="px-3 py-2 text-center font-medium" title={a.hint}>
                  <div className="flex flex-col items-center gap-1">
                    {a.label}
                    {!locked && (
                      <button type="button" onClick={() => accessActions.setColumn(u.id, a.key, !allOn)} className="text-[10px] font-normal text-primary hover:underline">
                        {allOn ? "Bỏ hết" : "Chọn hết"}
                      </button>
                    )}
                  </div>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {RESOURCES.map((r) => (
            <tr key={r.key} className="border-b border-border last:border-0">
              <td className="px-3 py-2 font-medium">{r.label}</td>
              {ACTIONS.map((a) => {
                if (!r.actions.includes(a.key)) return <td key={a.key} className="px-3 py-2 text-center text-muted-foreground/40">–</td>;
                const on = !!u.perms[r.key]?.includes(a.key);
                // Không cho tự khoá quyền vào tab Quản trị của chính tài khoản quản trị gốc
                const frozen = locked || (u.id === "me" && r.key === "admin");
                return (
                  <td key={a.key} className="px-3 py-2 text-center">
                    <input
                      type="checkbox"
                      className="size-4 cursor-pointer accent-[#2C8FF9] disabled:cursor-not-allowed disabled:opacity-60"
                      checked={on}
                      disabled={frozen}
                      aria-label={`${r.label} — ${a.label}`}
                      onChange={(e) => accessActions.togglePerm(u.id, r.key, a.key, e.target.checked)}
                    />
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ------------------------- Thông tin tài khoản ------------------------- */

function AccountSection() {
  const { me } = useAccess();
  const [saved, setSaved] = useState(false);
  const patch = (p: Partial<AccessUser>) => {
    accessActions.update(me.id, p);
    setSaved(true);
    window.setTimeout(() => setSaved(false), 1500);
  };
  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
      <section className="rounded-xl border border-border bg-card p-5">
        <div className="mb-4 flex items-center gap-3">
          <Avatar name={me.name} size={56} />
          <div className="min-w-0">
            <div className="truncate text-lg font-semibold">{me.name}</div>
            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <RoleBadge role={me.role} /> {me.dept}
              <span className="inline-flex items-center gap-1"><i className={cn("size-2 rounded-full", me.status === "active" ? "bg-[#1E8E5A]" : "bg-[#E36511]")} />{me.status === "active" ? "Đang hoạt động" : "Đã khoá"}</span>
            </div>
          </div>
          {saved && <span className="ml-auto inline-flex items-center gap-1 text-xs text-[#1E8E5A]"><Check className="size-3.5" /> Đã lưu</span>}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Label t="Họ và tên"><input className={field} value={me.name} onChange={(e) => patch({ name: e.target.value })} /></Label>
          <Label t="Email"><input className={field} type="email" placeholder="ten@congty.vn" value={me.email} onChange={(e) => patch({ email: e.target.value })} /></Label>
          <Label t="Điện thoại"><input className={field} placeholder="09xx xxx xxx" value={me.phone} onChange={(e) => patch({ phone: e.target.value })} /></Label>
          <Label t="Phòng ban">
            <select className={field} value={me.dept} onChange={(e) => patch({ dept: e.target.value })}>
              {DEPTS.map((d) => <option key={d}>{d}</option>)}
            </select>
          </Label>
        </div>
      </section>
      <section className="rounded-xl border border-border bg-card p-5">
        <h3 className="mb-1 flex items-center gap-2 text-sm font-semibold"><ShieldCheck className="size-4 text-[#1C4C97]" /> Quyền của tôi</h3>
        <p className="mb-3 text-xs text-muted-foreground">Vai trò: {ROLES[me.role].label}. {ROLES[me.role].desc}.</p>
        <PermMatrix u={me} locked />
      </section>
    </div>
  );
}

/* --------------------------- Người dùng & phân quyền --------------------------- */

function UsersSection() {
  const { users, acting } = useAccess();
  const [sel, setSel] = useState<string>(users[0]!.id);
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const [nu, setNu] = useState({ name: "", email: "", dept: DEPTS[1]!, role: "viewer" as RoleKey });
  const list = useMemo(() => users.filter((u) => `${u.name} ${u.email} ${u.dept}`.toLowerCase().includes(q.trim().toLowerCase())), [users, q]);
  const u = users.find((x) => x.id === sel) ?? users[0]!;
  const isMe = u.id === "me";

  return (
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,320px)_minmax(0,1fr)]">
      <section className="rounded-xl border border-border bg-card p-3">
        <div className="mb-2 flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
            <input className={cn(field, "pl-8")} placeholder="Tìm người dùng" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <Button size="sm" onClick={() => setAdding((v) => !v)} aria-label="Thêm người dùng" title="Thêm người dùng"><Plus className="size-4" /></Button>
        </div>
        {adding && (
          <div className="mb-2 grid gap-2 rounded-lg border border-dashed border-border p-2.5">
            <input className={field} placeholder="Họ và tên" value={nu.name} onChange={(e) => setNu({ ...nu, name: e.target.value })} />
            <input className={field} placeholder="Email" value={nu.email} onChange={(e) => setNu({ ...nu, email: e.target.value })} />
            <div className="grid grid-cols-2 gap-2">
              <select className={field} value={nu.dept} onChange={(e) => setNu({ ...nu, dept: e.target.value })}>{DEPTS.map((d) => <option key={d}>{d}</option>)}</select>
              <select className={field} value={nu.role} onChange={(e) => setNu({ ...nu, role: e.target.value as RoleKey })}>
                {(Object.keys(ROLES) as RoleKey[]).filter((r) => r !== "admin").map((r) => <option key={r} value={r}>{ROLES[r].label}</option>)}
              </select>
            </div>
            <Button size="sm" disabled={!nu.name.trim()} onClick={() => { const id = accessActions.add({ ...nu, name: nu.name.trim(), phone: "", status: "active" }); setSel(id); setAdding(false); setNu({ ...nu, name: "", email: "" }); }}>
              Tạo người dùng
            </Button>
          </div>
        )}
        <ul className="grid gap-1">
          {list.map((x) => (
            <li key={x.id}>
              <button type="button" onClick={() => setSel(x.id)} className={cn("flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors", x.id === u.id ? "bg-secondary" : "hover:bg-secondary/60")}>
                <Avatar name={x.name} size={32} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{x.name}{x.id === "me" && <span className="text-muted-foreground"> (Tôi)</span>}</span>
                  <span className="block truncate text-xs text-muted-foreground">{x.dept}</span>
                </span>
                <span className="flex shrink-0 flex-col items-end gap-1">
                  <RoleBadge role={x.role} />
                  {isCustom(x) && <span className="text-[10px] text-[#E36511]">Tuỳ chỉnh</span>}
                  {x.status === "locked" && <Lock className="size-3 text-[#E36511]" />}
                </span>
              </button>
            </li>
          ))}
          {list.length === 0 && <li className="px-2 py-4 text-center text-xs text-muted-foreground">Không có người dùng phù hợp</li>}
        </ul>
      </section>

      <section className="grid gap-4 rounded-xl border border-border bg-card p-5">
        <div className="flex flex-wrap items-center gap-3">
          <Avatar name={u.name} size={44} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-base font-semibold">{u.name}</div>
            <div className="text-xs text-muted-foreground">{u.dept} · {ROLES[u.role].label}</div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button size="sm" variant={acting?.id === u.id ? "default" : "outline"} onClick={() => accessActions.actAs(acting?.id === u.id ? null : u.id)} disabled={isMe}>
              <Eye className="mr-1.5 size-4" /> {acting?.id === u.id ? "Đang xem thử" : "Xem thử với quyền này"}
            </Button>
            {!isMe && (
              <Button size="sm" variant="outline" className="text-[#E36511]" onClick={() => { accessActions.remove(u.id); setSel("me"); }}>
                <Trash2 className="mr-1.5 size-4" /> Xoá
              </Button>
            )}
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Label t="Họ và tên"><input className={field} value={u.name} onChange={(e) => accessActions.update(u.id, { name: e.target.value })} /></Label>
          <Label t="Email"><input className={field} value={u.email} placeholder="ten@congty.vn" onChange={(e) => accessActions.update(u.id, { email: e.target.value })} /></Label>
          <Label t="Phòng ban">
            <select className={field} value={u.dept} onChange={(e) => accessActions.update(u.id, { dept: e.target.value })}>{DEPTS.map((d) => <option key={d}>{d}</option>)}</select>
          </Label>
          <Label t="Trạng thái">
            <select className={field} value={u.status} disabled={isMe} onChange={(e) => accessActions.update(u.id, { status: e.target.value as AccessUser["status"] })}>
              <option value="active">Đang hoạt động</option>
              <option value="locked">Đã khoá</option>
            </select>
          </Label>
        </div>

        <div className="grid gap-3 sm:grid-cols-[minmax(0,260px)_1fr] sm:items-end">
          <Label t="Vai trò (áp quyền mẫu)">
            <select className={field} value={u.role} disabled={isMe} onChange={(e) => accessActions.setRole(u.id, e.target.value as RoleKey)}>
              {(Object.keys(ROLES) as RoleKey[]).map((r) => <option key={r} value={r}>{ROLES[r].label}</option>)}
            </select>
          </Label>
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span className="min-w-0 flex-1">{ROLES[u.role].desc}</span>
            {isCustom(u) && (
              <Button size="sm" variant="outline" onClick={() => accessActions.resetPerms(u.id)}>
                <RotateCcw className="mr-1.5 size-3.5" /> Về quyền mẫu
              </Button>
            )}
          </div>
        </div>

        <div>
          <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold"><Users className="size-4 text-[#1C4C97]" /> Quyền theo từng tab</h3>
          <PermMatrix u={u} />
          {u.status === "locked" && <p className="mt-2 text-xs text-[#E36511]">Tài khoản đang khoá: mọi quyền bị vô hiệu cho đến khi mở lại.</p>}
        </div>
      </section>
    </div>
  );
}

/* --------------------------------- Trang --------------------------------- */

export function AdminPage() {
  const [tab, setTab] = useState<"account" | "perm">("account");
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Quản trị</h2>
        <div className="inline-flex gap-1 rounded-lg bg-muted p-1 text-sm">
          {([["account", "Thông tin tài khoản"], ["perm", "Người dùng & phân quyền"]] as const).map(([k, l]) => (
            <button key={k} type="button" onClick={() => setTab(k)} className={cn("rounded-md px-3 py-1.5 font-medium transition-colors", tab === k ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground")}>
              {l}
            </button>
          ))}
        </div>
      </div>
      {tab === "account" ? <AccountSection /> : <UsersSection />}
      <p className="text-xs text-muted-foreground">Phân quyền tự lưu trên trình duyệt này (bản xem trước); khi gắn vào hệ thống thật sẽ lưu theo tài khoản trên máy chủ.</p>
    </div>
  );
}
