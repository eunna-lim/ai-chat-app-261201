import { clientSlot, setMcpStorageWarning } from "@/lib/mcp/client-slot"
import { saveMcpServers } from "@/lib/mcp/storage"
import type { McpServerRecord } from "@/lib/mcp/types"
import { enqueueMcpWrite } from "@/lib/mcp/write-queue"
import { ensureHydrated } from "@/lib/persist/bootstrap"

type Listener = () => void

const SAVE_WARNING = "서버 설정을 저장하지 못했습니다."
const LOAD_WARNING = "서버 설정을 불러오지 못했습니다."

let bootStarted = false
let revision = 0

function emit() {
  for (const listener of clientSlot().serverListeners) listener()
}

function writeLatest() {
  const ticket = ++revision
  enqueueMcpWrite(async () => {
    if (ticket !== revision) return
    const servers = clientSlot().servers
    if (!servers) return
    const ok = await saveMcpServers(servers)
    if (ticket === revision) setMcpStorageWarning(ok ? null : SAVE_WARNING)
  })
}

function flush() {
  writeLatest()
}

function ensureLifecycle() {
  const slot = clientSlot()
  if (slot.saveListening || typeof window === "undefined") return
  slot.saveListening = true
  window.addEventListener("pagehide", flush)
}

function startBoot() {
  if (bootStarted || typeof window === "undefined") return
  bootStarted = true
  void ensureHydrated()
    .then((data) => {
      clientSlot().servers = data.servers
      emit()
    })
    .catch(() => {
      setMcpStorageWarning(LOAD_WARNING)
    })
}

export function subscribeMcpServers(listener: Listener) {
  ensureLifecycle()
  const slot = clientSlot()
  slot.serverListeners.add(listener)
  startBoot()
  return () => slot.serverListeners.delete(listener)
}

export function getMcpServersSnapshot(): McpServerRecord[] | null {
  if (typeof window === "undefined") return null
  return clientSlot().servers
}

export function getMcpServersServerSnapshot(): McpServerRecord[] | null {
  return null
}

export function subscribeMcpWarning(listener: Listener) {
  const slot = clientSlot()
  slot.warningListeners.add(listener)
  return () => slot.warningListeners.delete(listener)
}

export function getMcpWarningSnapshot() {
  return clientSlot().serverWarning
}

export function getMcpWarningServerSnapshot(): string | null {
  return null
}

export function updateMcpServers(recipe: (current: McpServerRecord[]) => McpServerRecord[]) {
  const slot = clientSlot()
  if (!slot.servers) return
  slot.servers = recipe(slot.servers)
  emit()
  writeLatest()
}
