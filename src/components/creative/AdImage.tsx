import { hookSize } from "@/lib/content/ad-image";

// Dibujo del anuncio para ImageResponse: solo acepta flexbox y estilos en línea.
export function AdImage({ photo, width, height, hook, cta, store }: { photo: string; width: number; height: number; hook: string; cta: string; store: string }) {
  const photoHeight = Math.round(height * 0.62);
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: "#0a0a0a", color: "#ffffff" }}>
      <div style={{ display: "flex", width: "100%", height: photoHeight, background: "#ffffff" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={photo} alt="" width={width} height={photoHeight} style={{ objectFit: "contain" }} />
      </div>
      <div style={{ display: "flex", flexDirection: "column", flex: 1, justifyContent: "space-between", padding: "44px 60px 52px" }}>
        <div style={{ display: "flex", fontSize: hookSize(hook), lineHeight: 1.08, letterSpacing: "-0.02em" }}>{hook}</div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 32 }}>
          <div style={{ display: "flex", color: "#a3a3a3" }}>{store}</div>
          {cta ? <div style={{ display: "flex", background: "#bef264", color: "#0a0a0a", borderRadius: 999, padding: "16px 34px" }}>{cta}</div> : null}
        </div>
      </div>
    </div>
  );
}
