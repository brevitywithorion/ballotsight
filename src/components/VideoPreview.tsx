import { useState } from "react";
import { AlertTriangle, CheckCircle2, Film, PlayCircle } from "lucide-react";

export function VideoPreview() {
  const [videoSrc, setVideoSrc] = useState<string>("/media/ballotsight-sample-30s.mp4");
  const [videoError, setVideoError] = useState(false);

  return (
    <div className="video-card">
      <div className="video-header">
        <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
          <Film size={15} color="#38bdf8" />
          <strong>
            {videoSrc.includes("sample-30s")
              ? "30-Second Product Demo — BallotSight L&A Audit"
              : "18-Second Raw L&A Test Deck Footage (Timestamped)"}
          </strong>
        </span>
        <span className="badge badge-fail">DIVERGENCE @ 00:06.0 · BALLOT #3</span>
      </div>

      {!videoError ? (
        <video
          key={videoSrc}
          className="video-player"
          controls
          playsInline
          preload="metadata"
          poster="/media/deck-b-ballot-03.png"
          onError={() => setVideoError(true)}
        >
          <source src={videoSrc} type="video/mp4" />
        </video>
      ) : (
        <div style={{ padding: 24, background: "#050a14" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12, color: "#7dd3fc" }}>
            <PlayCircle size={18} />
            <strong>Interactive 30s L&amp;A Audit Timeline Preview</strong>
          </div>
          <p style={{ margin: "0 0 12px", fontSize: "0.86rem", color: "#9eb0cc" }}>
            Independent Nemotron 3.5 Super VL tally tracks the printed tabulator tape ballot-by-ballot, diverges at{" "}
            <strong style={{ color: "#fb7185" }}>00:06.0 (Deck B Ballot #3)</strong>, and jumps directly to the causal
            frame.
          </p>
          <img
            src="/media/deck-b-ballot-03.png"
            alt="Causal ballot frame preview"
            className="media-thumb"
          />
        </div>
      )}

      <div className="video-footer">
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            className={"btn btn-sm " + (videoSrc.includes("sample-30s") ? "btn-primary" : "btn-secondary")}
            onClick={() => {
              setVideoError(false);
              setVideoSrc("/media/ballotsight-sample-30s.mp4");
            }}
          >
            30s Sample Video
          </button>
          <button
            type="button"
            className={"btn btn-sm " + (videoSrc.includes("la-test-deck") ? "btn-primary" : "btn-secondary")}
            onClick={() => {
              setVideoError(false);
              setVideoSrc("/media/la-test-deck-discrepancy.mp4");
            }}
          >
            Raw L&amp;A Deck Clip
          </button>
        </div>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <AlertTriangle size={14} color="#fb7185" />
          <CheckCircle2 size={14} color="#4ade80" />
          Fictional mock civic ballots
        </span>
      </div>
    </div>
  );
}
