import { BLOCKED_MESSAGE, QUOTA_MESSAGE, STREAM_ERROR_MESSAGE } from "@/lib/chat/errors"

export class UpstreamError extends Error {
  readonly code = "upstream_error"

  constructor() {
    super(STREAM_ERROR_MESSAGE)
    this.name = "UpstreamError"
  }
}

export class BlockedError extends Error {
  readonly code = "blocked"

  constructor() {
    super(BLOCKED_MESSAGE)
    this.name = "BlockedError"
  }
}

export class QuotaError extends Error {
  readonly code = "quota"

  constructor(message = QUOTA_MESSAGE) {
    super(message)
    this.name = "QuotaError"
  }
}
