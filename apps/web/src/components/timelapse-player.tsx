"use client";

import { useEffect, useRef, useState } from "react";
import { formatClock, shortHash } from "@/lib/protocol/stellar";
import { IconPause, IconPlay } from "./icons";

export type Marker = { id: string; label: string; seconds: number; close?: boolean };

export function TimelapsePlayer({
  duration,
  markers,
  hash,
  seekTo,
  onTime,
}: {
  duration: number;
  markers: Marker[];
  hash?: string;
  seekTo?: number | null;
  onTime: (seconds: number) => void;
}) {
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const onTimeRef = useRef(onTime);
  onTimeRef.current = onTime;

  useEffect(() => {
    if (seekTo == null) return;
    setTime(seekTo);
    setPlaying(true);
  }, [seekTo]);

  useEffect(() => {
    onTimeRef.current(time);
    if (playing && time >= duration) setPlaying(false);
  }, [time, duration, playing]);

  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      setTime((current) => Math.min(duration, current + 0.25));
    }, 250);
    return () => window.clearInterval(id);
  }, [playing, duration]);

  function scrub(value: number) {
    setTime(value);
    onTime(value);
  }

  const progress = duration === 0 ? 0 : (time / duration) * 100;

  return (
    <div className="hk-player">
      <div className="hk-player-row">
        <button className="hk-play" type="button" onClick={() => setPlaying((value) => !value)} aria-label={playing ? "Pausar" : "Reproducir"}>
          {playing ? <IconPause /> : <IconPlay />}
        </button>
        <div className="hk-player-meta">
          <strong className="mono">
            {formatClock(time)} / {formatClock(duration)}
          </strong>
          <p>Timelapse verificado · salta a cada desafío HK</p>
        </div>
        {hash && <span className="hk-hashpill mono">timelapse {shortHash(hash, 6, 4)}</span>}
      </div>
      <div className="hk-scrub" style={{ ["--p" as string]: `${progress}%` }}>
        <div className="hk-marker-ticks">
          {markers.map((marker) => (
            <i key={marker.id} style={{ left: `${(marker.seconds / duration) * 100}%` }} />
          ))}
        </div>
        <input
          type="range"
          min={0}
          max={duration}
          step={0.25}
          value={time}
          aria-label="Posición del timelapse"
          onChange={(event) => scrub(Number(event.target.value))}
        />
      </div>
      <div className="hk-markers">
        {markers.map((marker) => (
          <button
            key={marker.id}
            type="button"
            className={`mono ${marker.close ? "is-close" : ""}`}
            onClick={() => scrub(marker.seconds)}
          >
            {marker.label} {formatClock(marker.seconds)}
          </button>
        ))}
      </div>
    </div>
  );
}
