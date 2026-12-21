import { PlayCircle } from "lucide-react";
import { toEmbed } from "@/lib/format";

export function VideoPlayer({ url, title }: { url: string; title: string }) {
  const embed = toEmbed(url);
  if (!embed) {
    return (
      <div className="grid aspect-video place-items-center rounded-2xl border border-dashed border-border text-sm text-muted-foreground" data-testid="video-player-empty">
        <div className="flex flex-col items-center gap-2"><PlayCircle className="size-8" /> Video belum tersedia untuk modul ini</div>
      </div>
    );
  }
  return (
    <div className="overflow-hidden rounded-2xl bg-black shadow-xl ring-1 ring-white/10" data-testid="video-player">
      <div className="relative aspect-video">
        <iframe
          src={embed.src}
          title={title}
          className="absolute inset-0 size-full"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
          allowFullScreen
          loading="lazy"
          referrerPolicy="strict-origin-when-cross-origin"
        />
      </div>
      <div className="flex items-center justify-between bg-black/80 px-4 py-2 text-xs text-white/70">
        <span className="truncate">{title}</span>
        <span className="rounded-full bg-white/10 px-2 py-0.5 font-semibold" data-testid="video-provider">{embed.provider}</span>
      </div>
    </div>
  );
}
