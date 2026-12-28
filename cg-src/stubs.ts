export const usePresenceActivity = (_: unknown) => {}
export const getPref = <T,>(k: string): T | undefined => { try { return JSON.parse(localStorage.getItem('cg.' + k) ?? 'null') ?? undefined } catch { return undefined } }
export const setPref = (k: string, v: unknown) => { try { localStorage.setItem('cg.' + k, JSON.stringify(v)) } catch {} }
