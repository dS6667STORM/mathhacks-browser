import { useEffect } from 'react'
export default function AdGate({ onDone }: { onDone: () => void; kind?: string; label?: string }) { useEffect(() => { onDone() }, []); return null }
