import { useId, useRef, useState } from "react"
import { useMutation, useQuery } from "@tanstack/react-query"
import { FilmStrip, UploadSimple } from "@phosphor-icons/react"

import type { SocialAccount, SocialAsset, SocialMediaItem } from "@/api/social"
import { BusyButton, Button } from "@/components/common/button"
import { FormError } from "@/components/common/form-dialog"
import { errorMessage } from "@/lib/errors"
import { socialTakesCover } from "@/lib/social-options"
import { cn } from "@/lib/utils"
import { MediaPreview, UploadTile, type StagedUpload } from "./social-media"

export type FrameOption = "thumbOffsetMs" | "videoCoverTimestampMs"

type CoverChoices = {
  label: string
  hint: string
  /** The image files the platform takes as a cover, where it takes one. */
  accept?: string
  /** Where the platform keeps a chosen frame. YouTube keeps none, so its frame is saved as an image. */
  frameOption?: FrameOption
}

/** What a destination can choose as its video's cover, or null where its platform takes no cover. */
export function coverChoices(
  platform: SocialAccount["platform"],
  options: Record<string, unknown>,
): CoverChoices | null {
  if (platform === "youtube")
    return {
      label: "Thumbnail",
      hint: "JPEG or PNG up to 20 MB. 16:9 for videos, 9:16 for Shorts. Needs a verified channel.",
      accept: "image/jpeg,image/png",
    }
  if (platform === "instagram")
    return socialTakesCover(platform, options)
      ? {
          label: "Reel cover",
          hint: "A frame, or a JPEG up to 8 MB. 9:16 fits best.",
          accept: "image/jpeg",
          frameOption: "thumbOffsetMs",
        }
      : { label: "Video cover", hint: "A frame from the video.", frameOption: "thumbOffsetMs" }
  if (platform === "tiktok" && options.format === "video")
    return {
      label: "Video cover",
      hint: "TikTok takes a frame from the video, not an uploaded image.",
      frameOption: "videoCoverTimestampMs",
    }
  return null
}

export function frameTime(ms: number) {
  const seconds = Math.floor(ms / 100) / 10
  return `${Math.floor(seconds / 60)}:${(seconds % 60).toFixed(1).padStart(4, "0")}`
}

// YouTube recommends 3840 on the long side, and iOS refuses a canvas past about 16.7 megapixels.
const MAX_FRAME_SIDE = 3840

async function frameImage(video: HTMLVideoElement) {
  const scale = Math.min(1, MAX_FRAME_SIDE / Math.max(video.videoWidth, video.videoHeight))
  const canvas = document.createElement("canvas")
  canvas.width = Math.round(video.videoWidth * scale)
  canvas.height = Math.round(video.videoHeight * scale)
  canvas.getContext("2d")!.drawImage(video, 0, 0, canvas.width, canvas.height)
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.92))
  if (blob === null) throw new Error("This frame couldn’t be saved")
  return new File([blob], "thumbnail.jpg", { type: "image/jpeg" })
}

const SIGNED_LINK_FRESH_MS = 4 * 60_000

/**
 * Scrubs the video to a frame. It plays through this app's Worker, so a canvas may read the frame back, by one link the
 * Worker signs for this picker: signing on every seek would spend the key's rate limit.
 */
async function framesLink(videoId: string, signal: AbortSignal) {
  const response = await fetch(`/api/planner/frames/${encodeURIComponent(videoId)}`, { signal })
  if (!response.ok) throw new Error(((await response.json()) as { error: { message: string } }).error.message)
  return (await response.json()) as { url: string }
}

function FramePicker({
  videoId,
  startMs,
  capture,
  onPick,
  onClose,
}: {
  videoId: string
  startMs: number
  capture: boolean
  onPick: (ms: number, image: File | null) => void
  onClose: () => void
}) {
  const video = useRef<HTMLVideoElement>(null)
  // Each picker signs its own link, and signs again before that link's five minutes run out.
  const source = useQuery({
    queryKey: ["social", "media-frames", videoId, useId()],
    queryFn: ({ signal }) => framesLink(videoId, signal),
    staleTime: SIGNED_LINK_FRESH_MS,
    refetchInterval: SIGNED_LINK_FRESH_MS,
    refetchOnWindowFocus: true,
    gcTime: 0,
  })
  const [duration, setDuration] = useState(0)
  const [time, setTime] = useState(startMs / 1000)
  const [ready, setReady] = useState(false)
  const [unreadable, setUnreadable] = useState(false)
  const [played, setPlayed] = useState(false)
  // Saving a time needs the video's length, but saving an image needs the frame's pixels, which iOS loads only once
  // the video has played: it ignores preload, and a canvas drawn before that is black.
  const syncReady = (element: HTMLVideoElement) => {
    const needed = capture ? HTMLMediaElement.HAVE_CURRENT_DATA : HTMLMediaElement.HAVE_METADATA
    setReady(element.readyState >= needed && !element.seeking)
  }
  const pick = useMutation({
    mutationFn: async () => {
      const element = video.current!
      return { ms: Math.round(element.currentTime * 1000), image: capture ? await frameImage(element) : null }
    },
    onSuccess: ({ ms, image }) => onPick(ms, image),
  })
  return (
    <div className="space-y-2">
      {source.data && !unreadable && (
        <>
          <video
            ref={video}
            src={source.data.url}
            muted
            playsInline
            autoPlay
            preload="auto"
            aria-label="Frame preview"
            className="max-h-56 w-full rounded-lg bg-black object-contain"
            onLoadedMetadata={(event) => {
              setDuration(event.currentTarget.duration)
              if (time > 0) event.currentTarget.currentTime = time
              syncReady(event.currentTarget)
            }}
            // A tap plays it where autoplay is refused, as iOS refuses it in Low Power Mode.
            onClick={(event) => void event.currentTarget.play().catch(() => setUnreadable(true))}
            onPlaying={(event) => {
              setPlayed(true)
              event.currentTarget.pause()
              event.currentTarget.currentTime = time
            }}
            onLoadedData={(event) => syncReady(event.currentTarget)}
            onCanPlay={(event) => syncReady(event.currentTarget)}
            onEmptied={() => setReady(false)}
            onSeeking={() => setReady(false)}
            onSeeked={(event) => syncReady(event.currentTarget)}
            onError={() => setUnreadable(true)}
          />
          <div dir="ltr" className="flex items-center gap-2">
            <input
              type="range"
              aria-label="Video frame"
              aria-valuetext={frameTime(time * 1000)}
              min={0}
              // The very end is no frame, and TikTok would use the first one instead.
              max={Math.max(0, duration - 0.1)}
              step={0.1}
              value={time}
              disabled={duration === 0}
              className="min-w-0 flex-1 cursor-pointer accent-brand"
              onChange={(event) => {
                setTime(event.target.valueAsNumber)
                video.current!.currentTime = event.target.valueAsNumber
              }}
            />
            <span className="w-12 text-end text-xs tabular-nums text-muted-foreground">{frameTime(time * 1000)}</span>
          </div>
          {capture && duration > 0 && !played && (
            <p className="text-xs text-muted-foreground">{"Tap the video to load its frames."}</p>
          )}
        </>
      )}
      {source.isPending && <p className="text-xs text-muted-foreground">Loading the video…</p>}
      {source.error && <FormError>{errorMessage(source.error, "Could not load this file")}</FormError>}
      {unreadable && <FormError>This browser couldn’t read the video’s frames. Close them and try again.</FormError>}
      {pick.error && <FormError>{errorMessage(pick.error, "This frame couldn’t be saved")}</FormError>}
      <div className="flex gap-1.5">
        <BusyButton
          type="button"
          size="sm"
          pending={pick.isPending}
          disabled={!ready || unreadable}
          onClick={() => pick.mutate()}
        >
          Use this frame
        </BusyButton>
        {/* The button that opened the frames is gone, so focus lands on the way back. */}
        <Button type="button" variant="ghost" size="sm" autoFocus onClick={onClose}>
          Cancel
        </Button>
      </div>
    </div>
  )
}

/**
 * A video's cover for one account: an image, a frame, or the platform's own pick. An image chosen here never joins the
 * media the other accounts post.
 */
export function CoverField({
  platform,
  choices,
  options,
  media,
  sharesMedia,
  assets,
  cover,
  uploads,
  onImage,
  onUseMedia,
  onFrame,
  onClear,
  onRetry,
  onDiscard,
}: {
  platform: SocialAccount["platform"]
  choices: CoverChoices
  options: Record<string, unknown>
  media: readonly SocialMediaItem[]
  /** Whether another account in the post publishes that same list. */
  sharesMedia: boolean
  assets: ReadonlyMap<string, SocialAsset>
  cover: string | null
  uploads: readonly StagedUpload[]
  onImage: (file: File, frameOf: string | null) => void
  onUseMedia: (assetId: string) => void
  onFrame: (option: FrameOption, ms: number, videoId: string) => void
  onClear: () => void
  onRetry: (upload: StagedUpload) => void
  onDiscard: (upload: StagedUpload) => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const [picking, setPicking] = useState<string | null>(null)
  const { label, hint, accept, frameOption } = choices
  const found = media.map((item) => assets.get(item.assetId))
  const video = found.find((asset) => asset?.contentType === "video/mp4")
  const photo = found.find((asset) => asset !== undefined && asset.contentType !== "video/mp4")
  const imageId = accept === undefined ? null : cover
  const saved = frameOption === undefined ? undefined : options[frameOption]
  const frame = imageId === null && typeof saved === "number" ? saved : null
  const chosen = imageId !== null || frame !== null
  if (video === undefined && !chosen && uploads.length === 0) return null
  // A photo left beside the video is nearly always its thumbnail, and there the other accounts would post it.
  const stray = accept !== undefined && media.length === 2 && video !== undefined ? photo : undefined
  const shownImage = imageId === null ? stray : assets.get(imageId)
  return (
    <section aria-label={label} className="space-y-2.5 rounded-xl bg-background/70 p-3">
      <div className="flex items-start gap-3">
        {uploads.map((upload) => (
          <div key={upload.id} className="w-20 shrink-0">
            <UploadTile upload={upload} onRetry={() => onRetry(upload)} onDiscard={() => onDiscard(upload)} />
          </div>
        ))}
        {uploads.length === 0 && (
          <span
            className={cn(
              "flex shrink-0 items-center justify-center overflow-hidden rounded-lg bg-surface-medium text-muted-foreground",
              platform === "youtube" ? "h-14 w-24" : "h-20 w-12",
            )}
          >
            {shownImage ? (
              <MediaPreview asset={shownImage} altText={label} className="size-full" />
            ) : frame !== null && video?.url ? (
              <video
                key={frame}
                // A time fragment paints that frame; at exactly 0 some browsers paint nothing.
                src={`${video.url}#t=${Math.max(frame, 1) / 1000}`}
                aria-label={label}
                muted
                playsInline
                preload="metadata"
                className="size-full object-cover"
              />
            ) : (
              <FilmStrip size={18} />
            )}
          </span>
        )}
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-medium text-foreground">{label}</h4>
            {chosen && (
              <Button type="button" variant="ghost" size="sm" className="-my-1.5 -me-1.5" onClick={onClear}>
                Remove
              </Button>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            {imageId !== null || stray
              ? "Your image"
              : frame !== null
                ? `Frame at ${frameTime(frame)}`
                : platform === "youtube"
                  ? "YouTube picks a frame unless you choose one."
                  : "The first frame, unless you choose another."}
          </p>
          <p className="text-[11px] leading-4 text-muted-foreground">{hint}</p>
        </div>
      </div>
      {stray && (
        <div className="space-y-1.5 text-xs leading-5 text-muted-foreground">
          {sharesMedia && (
            <p>The photo in the media would post on other accounts too. If it’s the cover, keep it here instead.</p>
          )}
          <Button type="button" variant="secondary" size="sm" onClick={() => onUseMedia(stray.id)}>
            Use that photo as the cover
          </Button>
        </div>
      )}
      {video !== undefined && picking === video.id ? (
        <FramePicker
          key={video.id}
          videoId={video.id}
          startMs={frame ?? 0}
          capture={frameOption === undefined}
          onClose={() => setPicking(null)}
          onPick={(ms, file) => {
            setPicking(null)
            if (file) onImage(file, video.id)
            else onFrame(frameOption!, ms, video.id)
          }}
        />
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {video !== undefined && (
            <Button type="button" variant="secondary" size="sm" onClick={() => setPicking(video.id)}>
              <FilmStrip size={14} />
              Choose a frame
            </Button>
          )}
          {accept !== undefined && (
            <>
              <input
                ref={input}
                type="file"
                accept={accept}
                aria-label="Choose a cover image"
                className="sr-only"
                tabIndex={-1}
                onChange={(event) => {
                  const file = event.target.files?.[0]
                  if (file) onImage(file, null)
                  event.target.value = ""
                }}
              />
              <Button type="button" variant="secondary" size="sm" onClick={() => input.current?.click()}>
                <UploadSimple size={14} />
                Upload image
              </Button>
            </>
          )}
        </div>
      )}
      {uploads.map((upload) =>
        upload.state.kind === "failed" ? (
          <FormError key={upload.id}>{`${upload.file.name} didn’t upload: ${upload.state.error}`}</FormError>
        ) : null,
      )}
    </section>
  )
}
