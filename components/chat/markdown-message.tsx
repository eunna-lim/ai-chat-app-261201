import type { ComponentProps, JSX } from "react"
import Markdown, { type ExtraProps } from "react-markdown"
import remarkGfm from "remark-gfm"
import { cn } from "@/lib/utils"

const remarkPlugins = [remarkGfm]

type TagProps<T extends keyof JSX.IntrinsicElements> = ComponentProps<T> & ExtraProps

function withoutNode<T extends { node?: unknown }>({ node, ...props }: T) {
  void node
  return props
}

function MarkdownLink(props: TagProps<"a">) {
  const { href, children, ...rest } = withoutNode(props)
  if (!href) return <span>{children}</span>
  return (
    <a
      {...rest}
      href={href}
      target="_blank"
      rel="noreferrer noopener"
      className="underline underline-offset-2"
    >
      {children}
    </a>
  )
}

function MarkdownImage(props: TagProps<"img">) {
  const { src, alt, ...rest } = withoutNode(props)
  if (!src) return null
  return (
    // Hosts in model markdown are not known ahead of time.
    // eslint-disable-next-line @next/next/no-img-element
    <img {...rest} src={src} alt={alt ?? ""} className="my-2 max-h-80 max-w-full rounded-md" />
  )
}

const components = {
  a: MarkdownLink,
  img: MarkdownImage,
  h1: (props: TagProps<"h1">) => (
    <h2 {...withoutNode(props)} className="mt-3 mb-1 text-base font-semibold first:mt-0" />
  ),
  h2: (props: TagProps<"h2">) => (
    <h3 {...withoutNode(props)} className="mt-3 mb-1 text-sm font-semibold first:mt-0" />
  ),
  h3: (props: TagProps<"h3">) => (
    <h3 {...withoutNode(props)} className="mt-3 mb-1 text-sm font-semibold first:mt-0" />
  ),
  h4: (props: TagProps<"h4">) => (
    <h4 {...withoutNode(props)} className="mt-3 mb-1 text-sm font-semibold first:mt-0" />
  ),
  h5: (props: TagProps<"h5">) => (
    <h5 {...withoutNode(props)} className="mt-3 mb-1 text-sm font-medium first:mt-0" />
  ),
  h6: (props: TagProps<"h6">) => (
    <h6 {...withoutNode(props)} className="mt-3 mb-1 text-sm font-medium first:mt-0" />
  ),
  p: (props: TagProps<"p">) => (
    <p {...withoutNode(props)} className="my-2 leading-relaxed first:mt-0 last:mb-0" />
  ),
  ul: (props: TagProps<"ul">) => (
    <ul {...withoutNode(props)} className="my-2 list-disc space-y-1 pl-5 first:mt-0 last:mb-0" />
  ),
  ol: (props: TagProps<"ol">) => (
    <ol {...withoutNode(props)} className="my-2 list-decimal space-y-1 pl-5 first:mt-0 last:mb-0" />
  ),
  li: (props: TagProps<"li">) => <li {...withoutNode(props)} className="[&>p]:my-1" />,
  blockquote: (props: TagProps<"blockquote">) => (
    <blockquote
      {...withoutNode(props)}
      className="my-2 border-l-2 border-border pl-3 text-muted-foreground first:mt-0 last:mb-0"
    />
  ),
  hr: (props: TagProps<"hr">) => <hr {...withoutNode(props)} className="my-3 border-border" />,
  strong: (props: TagProps<"strong">) => (
    <strong {...withoutNode(props)} className="font-semibold" />
  ),
  em: (props: TagProps<"em">) => <em {...withoutNode(props)} />,
  del: (props: TagProps<"del">) => <del {...withoutNode(props)} className="line-through" />,
  pre: (props: TagProps<"pre">) => (
    <pre
      {...withoutNode(props)}
      className="my-2 overflow-x-auto rounded-md bg-background p-3 font-mono text-xs first:mt-0 last:mb-0 [&_code]:bg-transparent [&_code]:p-0"
    />
  ),
  code: (props: TagProps<"code">) => (
    <code
      {...withoutNode(props)}
      className={cn("rounded-md bg-background px-1 py-0.5 font-mono text-[0.85em]", props.className)}
    />
  ),
  table: (props: TagProps<"table">) => (
    <div className="my-2 overflow-x-auto first:mt-0 last:mb-0">
      <table {...withoutNode(props)} className="w-full border-collapse text-left text-xs" />
    </div>
  ),
  th: (props: TagProps<"th">) => (
    <th {...withoutNode(props)} className="border border-border bg-background px-2 py-1 font-semibold" />
  ),
  td: (props: TagProps<"td">) => (
    <td {...withoutNode(props)} className="border border-border px-2 py-1 align-top" />
  ),
  input: (props: TagProps<"input">) => (
    <input {...withoutNode(props)} disabled className="mr-2 align-middle" />
  ),
}

export function MarkdownMessage({ text }: { text: string }) {
  return (
    <Markdown remarkPlugins={remarkPlugins} skipHtml components={components}>
      {text}
    </Markdown>
  )
}
