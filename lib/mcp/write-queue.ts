let chain: Promise<void> = Promise.resolve()

export function enqueueMcpWrite(task: () => Promise<void>) {
  chain = chain.then(task, task)
}

export function whenMcpWritesFinish() {
  return chain
}
