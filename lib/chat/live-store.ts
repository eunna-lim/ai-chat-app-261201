import { saveChatStore } from "@/lib/chat/storage"
import type { ChatStore } from "@/lib/chat/types"
import { ensureHydrated } from "@/lib/persist/bootstrap"

type Listener = () => void

const SAVE_WARNING = "대화를 저장하지 못했습니다."
const LOAD_WARNING = "대화를 불러오지 못했습니다."
const SAVE_DELAY = 800

let memory: ChatStore | null = null
let warning: string | null = null
let bootStarted = false
let revision = 0
let timer: number | null = null
let chain: Promise<void> = Promise.resolve()
let listening = false
const listeners = new Set<Listener>()
const warningListeners = new Set<Listener>()

function emit() {
  for (const listener of listeners) listener()
}

function setWarning(next: string | null) {
  if (warning === next) return
  warning = next
  for (const listener of warningListeners) listener()
}

function writeLatest() {
  const ticket = ++revision
  chain = chain.then(async () => {
    if (ticket !== revision) return
    const snapshot = memory
    if (!snapshot) return
    const ok = await saveChatStore(snapshot)
    if (ticket === revision) setWarning(ok ? null : SAVE_WARNING)
  })
}

function scheduleSave() {
  if (timer !== null) window.clearTimeout(timer)
  timer = window.setTimeout(() => {
    timer = null
    writeLatest()
  }, SAVE_DELAY)
}

export function flushChatStore() {
  if (typeof window === "undefined") return
  if (timer !== null) {
    window.clearTimeout(timer)
    timer = null
  }
  writeLatest()
}

function ensureLifecycle() {
  if (listening || typeof window === "undefined") return
  listening = true
  window.addEventListener("pagehide", () => flushChatStore())
}

function startBoot() {
  if (bootStarted || typeof window === "undefined") return
  bootStarted = true
  void ensureHydrated()
    .then((data) => {
      memory = data.chat
      emit()
    })
    .catch(() => {
      setWarning(LOAD_WARNING)
      emit()
    })
}

export function subscribeChatStore(listener: Listener) {
  ensureLifecycle()
  listeners.add(listener)
  startBoot()
  return () => listeners.delete(listener)
}

export function getChatStoreSnapshot(): ChatStore | null {
  if (typeof window === "undefined") return null
  return memory
}

export function getChatStoreServerSnapshot(): ChatStore | null {
  return null
}

export function subscribeStorageWarning(listener: Listener) {
  warningListeners.add(listener)
  return () => warningListeners.delete(listener)
}

export function getStorageWarningSnapshot(): string | null {
  return warning
}

export function getStorageWarningServerSnapshot(): string | null {
  return null
}

export function updateChatStore(recipe: (current: ChatStore) => ChatStore) {
  if (!memory) return
  memory = recipe(memory)
  emit()
  scheduleSave()
}
