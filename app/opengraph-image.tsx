import { ImageResponse } from "next/og";

export const alt = "Stellar Bridge";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Image() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#000",
          color: "#fff",
          fontSize: 96,
        }}
      >
        Stellar Bridge
      </div>
    ),
    size
  );
}