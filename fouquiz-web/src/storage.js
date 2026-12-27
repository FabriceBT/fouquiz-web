export const store = {
  get: (k) => { try { return localStorage.getItem(k) } catch { return null } },
  set: (k, v) => { try { localStorage.setItem(k, v) } catch { /* stockage refusé */ } },
  del: (k) => { try { localStorage.removeItem(k) } catch { /* stockage refusé */ } },
}
