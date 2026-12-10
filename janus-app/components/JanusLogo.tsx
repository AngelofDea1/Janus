/* eslint-disable @next/next/no-img-element -- small static wordmark */
import React from "react";

export default function JanusLogo({ className = "" }: { className?: string }) {
  return <img src="/janus-logo-white.png" alt="Janus" className={className} draggable={false} />;
}
