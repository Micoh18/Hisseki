"use client";

type Props = {
  code: string;
  ledger?: number;
};

export function ChallengeStamp({ code, ledger }: Props) {
  return (
    <div className="hk-stamp">
      <img src="/assets/hisseki-logo-mark.svg" alt="" />
      <div>
        <strong className="mono">{code}</strong>
        {typeof ledger === "number" && <span className="ledger mono">Ledger #{ledger}</span>}
        <span>Proof of human process</span>
        <span>hisseki.app</span>
      </div>
    </div>
  );
}

export async function downloadStampPng(code: string, ledger?: number): Promise<void> {
  const canvas = document.createElement("canvas");
  const scale = 2;
  const width = 640;
  const height = 180;
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.scale(scale, scale);

  const radius = 18;
  ctx.beginPath();
  ctx.moveTo(radius, 8);
  ctx.arcTo(width - 8, 8, width - 8, height - 8, radius);
  ctx.arcTo(width - 8, height - 8, 8, height - 8, radius);
  ctx.arcTo(8, height - 8, 8, 8, radius);
  ctx.arcTo(8, 8, width - 8, 8, radius);
  ctx.closePath();
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.strokeStyle = "rgba(20,20,19,0.16)";
  ctx.lineWidth = 2;
  ctx.stroke();

  const image = await loadImage("/assets/hisseki-logo-mark.svg");
  ctx.drawImage(image, 28, 40, 96, 96);

  ctx.strokeStyle = "#e6e4de";
  ctx.beginPath();
  ctx.moveTo(150, 36);
  ctx.lineTo(150, height - 36);
  ctx.stroke();

  const mono = getComputedStyle(document.body).getPropertyValue("--font-mono") || "ui-monospace, monospace";
  ctx.fillStyle = "#141413";
  ctx.font = `600 54px ${mono}`;
  ctx.fillText(code, 176, 86);
  ctx.fillStyle = "#5e5d58";
  ctx.font = `500 18px ${mono}`;
  ctx.fillText(typeof ledger === "number" ? `LEDGER #${ledger}` : "DEMO LOCAL", 176, 118);
  ctx.fillStyle = "#8c8a82";
  ctx.font = `500 13px ${mono}`;
  ctx.fillText("PROOF OF HUMAN PROCESS  ·  HISSEKI.APP", 176, 146);

  const url = canvas.toDataURL("image/png");
  const link = document.createElement("a");
  link.href = url;
  link.download = `hisseki-${code}.png`;
  link.click();
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("No se pudo dibujar el sello."));
    image.src = src;
  });
}
