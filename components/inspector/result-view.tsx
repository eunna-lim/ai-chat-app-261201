import { redactResultImages, resultImages } from "@/lib/mcp/result-media"

export function ResultView({ result }: { result: unknown }) {
  const images = resultImages(result)
  const printed =
    typeof result === "string" ? redactResultImages(result) : JSON.stringify(redactResultImages(result), null, 2)

  return (
    <div className="flex flex-col gap-3">
      {images.map((image, index) => (
        // The image comes from the connected MCP server, not a known remote host.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={index}
          src={image.src}
          alt={image.alt}
          className="max-h-[32rem] max-w-full rounded-md border border-border object-contain"
        />
      ))}
      {typeof printed === "string" && printed.length > 0 ? (
        <pre className="overflow-x-auto rounded-md bg-background p-3 font-mono text-xs wrap-break-word whitespace-pre-wrap">
          {printed}
        </pre>
      ) : null}
    </div>
  )
}
