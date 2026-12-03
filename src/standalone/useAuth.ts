export function useAuth() {
  return { isAdmin: false, loading: false, canViewReport: () => true } as any;
}
