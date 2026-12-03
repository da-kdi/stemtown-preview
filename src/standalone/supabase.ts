// Stub: bản standalone không có backend. Mọi truy vấn trả về rỗng.
const empty = { data: [], error: null };
const chain: any = new Proxy(function () {}, {
  get: (_t, p) => (p === "then" ? (r: (v: unknown) => void) => r(empty) : chain),
  apply: () => chain,
});
export const supabase: any = {
  from: () => chain,
  functions: { invoke: async () => ({ data: null, error: new Error("standalone") }) },
  auth: { getSession: async () => ({ data: { session: null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
};
