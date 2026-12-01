// Ikon garis sederhana (SVG inline) untuk rak komponen dan tombol.
import type { PartType } from '../lab/catalog';

const S = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

export function PartIcon({ type, size = 30 }: { type: PartType; size?: number }) {
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} aria-hidden {...S}>
      {ICONS[type]}
    </svg>
  );
}

const ICONS: Record<PartType, React.ReactNode> = {
  uno: (
    <>
      <path d="M4 8h22l2 2v14H4z" />
      <rect x="2" y="11" width="5" height="5" />
      <rect x="2" y="19" width="5" height="3.5" />
      <rect x="13" y="18" width="12" height="3.4" />
      <path d="M11 8v-0.1M15 8v-0.1M19 8v-0.1M23 8v-0.1" strokeWidth="2.6" />
    </>
  ),
  esp32: (
    <>
      <rect x="3" y="9" width="26" height="14" rx="1.5" />
      <rect x="14" y="11.5" width="9" height="9" rx="1" />
      <rect x="2" y="13.5" width="4" height="5" />
      <path d="M25 12h3v8h-3" />
      <path d="M8 7v2M12 7v2M16 7v2M20 7v2M24 7v2M8 23v2M12 23v2M16 23v2M20 23v2M24 23v2" />
    </>
  ),
  led: (
    <>
      <path d="M10.5 19v-6.5a5.5 5.5 0 0 1 11 0V19" />
      <path d="M8 19h16M13 19v8M19 19v6" />
      <path d="M16 3v2M6.5 6.5l1.4 1.4M25.5 6.5l-1.4 1.4" opacity=".55" />
    </>
  ),
  rgb: (
    <>
      <path d="M10.5 19v-6.5a5.5 5.5 0 0 1 11 0V19" />
      <path d="M8 19h16M11.5 19v7M14.5 19v8M17.5 19v7M20.5 19v6" />
      <circle cx="13.6" cy="13" r="1.1" fill="#ff5a4d" stroke="none" />
      <circle cx="16" cy="10.4" r="1.1" fill="#3be07f" stroke="none" />
      <circle cx="18.4" cy="13" r="1.1" fill="#4d9bff" stroke="none" />
    </>
  ),
  buzzer: (
    <>
      <circle cx="13" cy="16" r="8.5" />
      <circle cx="13" cy="16" r="2" />
      <path d="M24.5 11.5q3 4.5 0 9M27.6 8.8q5 7.2 0 14.4" opacity=".6" />
    </>
  ),
  lcd: (
    <>
      <rect x="3" y="8" width="26" height="16" rx="2" />
      <rect x="6.5" y="11.5" width="19" height="9" rx="1" />
      <path d="M9 15h8M9 17.5h12" opacity=".7" />
    </>
  ),
  seg7: (
    <>
      <rect x="3" y="9" width="26" height="14" rx="2" />
      <path d="M7.5 13h3v6h-3zM13 13h3v6h-3zM19.5 13h3v6h-3z" />
      <path d="M17.7 14.5v0.1M17.7 17.5v0.1" strokeWidth="2" />
    </>
  ),
  oled: (
    <>
      <rect x="4" y="4" width="24" height="24" rx="2" />
      <rect x="7" y="10" width="18" height="13" rx="1" />
      <path d="M10 15h8M10 18.5h12" opacity=".7" />
      <path d="M11 7h0.1M14.3 7h0.1M17.7 7h0.1M21 7h0.1" strokeWidth="2.2" />
    </>
  ),
  neopixel: (
    <>
      <circle cx="16" cy="16" r="11" />
      <circle cx="16" cy="16" r="5.5" />
      <path d="M16 7.6v0.1M21.9 10.1v0.1M24.4 16v0.1M21.9 21.9v0.1M16 24.4v0.1M10.1 21.9v0.1M7.6 16v0.1M10.1 10.1v0.1" strokeWidth="2.6" />
    </>
  ),
  keypad: (
    <>
      <rect x="6" y="3" width="20" height="24" rx="2" />
      <path d="M10 8h2M15 8h2M20 8h2M10 12.5h2M15 12.5h2M20 12.5h2M10 17h2M15 17h2M20 17h2M10 21.5h2M15 21.5h2M20 21.5h2" strokeWidth="2.2" />
      <path d="M11 27v3M14.3 27v3M17.7 27v3M21 27v3" />
    </>
  ),
  pir: (
    <>
      <rect x="4" y="16" width="24" height="9" rx="1.5" />
      <path d="M7.5 16a8.5 8.5 0 0 1 17 0" />
      <path d="M10.5 16l5.5-7 5.5 7" opacity=".5" />
      <path d="M12 25v3M16 25v3M20 25v3" />
    </>
  ),
  ir: (
    <>
      <rect x="4" y="10" width="20" height="12" rx="1.5" />
      <circle cx="25.5" cy="13.5" r="2.2" />
      <circle cx="25.5" cy="18.5" r="2.2" />
      <path d="M8 14h6M8 18h4" opacity=".6" />
    </>
  ),
  soil: (
    <>
      <path d="M9 17h14l-2 10H11z" />
      <path d="M7.5 14h17v3h-17z" />
      <path d="M16 14V7M16 11c-3 0-4-2.5-4-4 2.5 0 4 1.5 4 4zM16 10c3 0 4-2.5 4-4-2.5 0-4 1.5-4 4z" />
    </>
  ),
  mq2: (
    <>
      <rect x="4" y="18" width="24" height="9" rx="1.5" />
      <path d="M10 18v-4a6 6 0 0 1 12 0v4" />
      <path d="M13 14h6M13 11.5h6" opacity=".6" />
      <path d="M8 8c1-1.5 0-3 1-4.5M24 8c1-1.5 0-3 1-4.5" opacity=".7" />
    </>
  ),
  rain: (
    <>
      <rect x="11" y="15" width="18" height="12" rx="1" />
      <path d="M14 18h12M14 21h12M14 24h12" opacity=".55" />
      <rect x="3" y="19" width="6" height="6" rx="1" />
      <path d="M8 5c-1.6 2-1.6 3.8 0 4.6 1.6-.8 1.6-2.6 0-4.6zM17 3c-1.6 2-1.6 3.8 0 4.6 1.6-.8 1.6-2.6 0-4.6zM25 6c-1.6 2-1.6 3.8 0 4.6 1.6-.8 1.6-2.6 0-4.6z" />
    </>
  ),
  rfid: (
    <>
      <rect x="4" y="7" width="20" height="18" rx="1.5" />
      <rect x="8" y="11" width="12" height="10" rx="1.5" opacity=".6" />
      <path d="M26 11c1.6 1.3 1.6 8.7 0 10M28.5 8.5c2.6 2.4 2.6 12.6 0 15" />
    </>
  ),
  hx711: (
    <>
      <path d="M5 13h22" />
      <path d="M9 13l2-5h10l2 5" />
      <rect x="7" y="17" width="18" height="5" rx="1" />
      <path d="M12 22v4h8v-4" />
    </>
  ),
  stepper: (
    <>
      <circle cx="20" cy="16" r="8" />
      <circle cx="20" cy="16" r="2" />
      <rect x="3" y="9" width="8" height="14" rx="1" />
      <path d="M11 13h3M11 16h3M11 19h3" opacity=".6" />
    </>
  ),
  pump: (
    <>
      <rect x="7" y="13" width="14" height="14" rx="2" />
      <path d="M11 13V9h6v4M17 10h5l2 3" />
      <path d="M24.5 17c1.8 2.2 1.8 4.5 0 5.5-1.8-1-1.8-3.3 0-5.5z" />
    </>
  ),
  joystick: (
    <>
      <rect x="5" y="12" width="22" height="15" rx="2" />
      <circle cx="16" cy="12" r="6" />
      <circle cx="16" cy="12" r="2" />
      <path d="M16 3v3M10 6l2 2M22 6l-2 2" opacity=".6" />
    </>
  ),
  relay: (
    <>
      <rect x="3" y="7" width="26" height="18" rx="1.5" />
      <rect x="11" y="10" width="11" height="12" rx="1" />
      <path d="M6 12h2M6 16h2M6 20h2M25 11.5h2M25 16h2M25 20.5h2" strokeWidth="2.2" />
    </>
  ),
  resistor: (
    <>
      <path d="M2 16h6M24 16h6" />
      <rect x="8" y="12" width="16" height="8" rx="3" />
      <path d="M12 12v8M15 12v8M20 12v8" opacity=".6" />
    </>
  ),
  ledbare: (
    <>
      <path d="M10 14a6 6 0 0 1 12 0v6H10z" />
      <path d="M9 20h14M13 20v9M19 20v6" />
      <path d="M24 6l3-3M26 10l4-1" opacity=".6" />
    </>
  ),
  lamp: (
    <>
      <circle cx="16" cy="12" r="8" />
      <path d="M12 12l2 3 2-3 2 3 2-3" opacity=".7" />
      <path d="M12 20h8v5h-8zM14 25v4M18 25v4" />
    </>
  ),
  switch: (
    <>
      <path d="M3 20h7M22 20h7" />
      <circle cx="10" cy="20" r="1.6" />
      <circle cx="22" cy="20" r="1.6" />
      <path d="M11 19l10-7" />
    </>
  ),
  pushbtn: (
    <>
      <rect x="9" y="15" width="14" height="9" rx="1.5" />
      <rect x="12.5" y="10" width="7" height="5" rx="1" />
      <path d="M4 24h5M23 24h5" />
    </>
  ),
  cellpack: (
    <>
      <rect x="4" y="11" width="22" height="10" rx="2" />
      <path d="M26 14h3v4h-3" />
      <path d="M9 16h4M11 14v4M19 16h3" opacity=".7" />
    </>
  ),
  capacitor: (
    <>
      <path d="M3 16h10M19 16h10" />
      <path d="M13 8v16" />
      <path d="M19 8c-2 4-2 12 0 16" />
    </>
  ),
  diode: (
    <>
      <path d="M3 16h8M21 16h8" />
      <path d="M11 9v14l10-7z" />
      <path d="M21 9v14" />
    </>
  ),
  ldrbare: (
    <>
      <circle cx="16" cy="17" r="8" />
      <path d="M12 15h8M12 18h8M12 21h8" opacity=".6" />
      <path d="M6 4l4 5M11 2l2 5" />
    </>
  ),
  multimeter: (
    <>
      <rect x="7" y="3" width="18" height="26" rx="3" />
      <rect x="10" y="6" width="12" height="6" rx="1" />
      <circle cx="16" cy="19" r="4" />
      <path d="M16 19l2-2" />
    </>
  ),
  sr595: (
    <>
      <rect x="9" y="5" width="14" height="22" rx="1.5" />
      <path d="M5 9h4M5 13h4M5 17h4M5 21h4M23 9h4M23 13h4M23 17h4M23 21h4" opacity=".6" />
      <circle cx="13" cy="8.5" r="1" />
    </>
  ),
  photogate: (
    <>
      <path d="M7 25V9h5v11h8V9h5v16z" />
      <path d="M12 14.5h8" strokeDasharray="1.6 1.6" opacity=".7" />
      <circle cx="9.5" cy="6" r="1.2" />
    </>
  ),
  freefall: (
    <>
      <rect x="12" y="4" width="8" height="24" rx="2" />
      <circle cx="16" cy="15" r="2.4" />
      <path d="M8 10h3M8 21h3M21 10h3M21 21h3" opacity=".7" />
      <path d="M10 28h12" />
    </>
  ),
  pendulum: (
    <>
      <path d="M6 5h20M16 5l5 15" />
      <circle cx="21.5" cy="22" r="3.2" />
      <path d="M16 5v20" strokeDasharray="1.6 2" opacity=".5" />
      <path d="M11 27h12" opacity=".7" />
    </>
  ),
  optbench: (
    <>
      <path d="M3 24h26" />
      <circle cx="7" cy="14" r="3.4" />
      <path d="M11.5 11.5l4-2M11.5 16.5l4 2M12 14h4" opacity=".7" />
      <rect x="21" y="10" width="5" height="8" rx="1" />
      <path d="M23.5 18v6" />
    </>
  ),
  touchpad: (
    <>
      <rect x="5" y="9" width="22" height="16" rx="2" />
      <circle cx="16" cy="17" r="5" />
      <path d="M16 3.5v3.5M11.5 5l1.6 2.6M20.5 5l-1.6 2.6" opacity=".6" />
    </>
  ),
  // ── paket sekolah ──
  pulse: (
    <>
      <path d="M16 26.5S5 19.6 5 12.3A5.3 5.3 0 0 1 16 9.6a5.3 5.3 0 0 1 11 2.7c0 7.3-11 14.2-11 14.2z" />
      <path d="M7.5 16h4.2l1.8-3.6 2.8 7 2-4.4h6.2" />
    </>
  ),
  ph: (
    <>
      <path d="M12 3.5v8.5l-5.5 10.6A2.6 2.6 0 0 0 8.8 26.5h14.4a2.6 2.6 0 0 0 2.3-3.9L20 12V3.5" />
      <path d="M10 3.5h12M9.4 19h13.2" />
      <text x="16" y="24.6" textAnchor="middle" fontSize="6.4" fontWeight="700" stroke="none" fill="currentColor" fontFamily="sans-serif">pH</text>
    </>
  ),
  tds: (
    <>
      <path d="M16 4s-8 9.2-8 14.4a8 8 0 0 0 16 0C24 13.2 16 4 16 4z" />
      <circle cx="13" cy="18" r="1" fill="currentColor" />
      <circle cx="18.5" cy="15.5" r="1" fill="currentColor" />
      <circle cx="17.5" cy="21.5" r="1" fill="currentColor" />
    </>
  ),
  solar: (
    <>
      <path d="M6 12h20l3 13H3z" />
      <path d="M11.6 12l-1.6 13M20.4 12l1.6 13M4.6 18.5h22.8" />
      <circle cx="24" cy="5.5" r="2.4" />
      <path d="M19.8 5.5h-1.6M24 1.3v-0.1M28.2 5.5h0.1" opacity=".6" />
    </>
  ),
  rtc: (
    <>
      <circle cx="16" cy="16" r="10.5" />
      <path d="M16 9.5V16l4.2 2.6" />
      <path d="M16 3v2.4M29 16h-2.4M16 29v-2.4M3 16h2.4" opacity=".6" />
    </>
  ),
  mic: (
    <>
      <rect x="11.5" y="3.5" width="9" height="15" rx="4.5" />
      <path d="M7.5 14.5a8.5 8.5 0 0 0 17 0M16 23v5M11.5 28h9" />
    </>
  ),
  button: (
    <>
      <rect x="6" y="18" width="20" height="7" rx="1.5" />
      <rect x="10.5" y="11" width="11" height="7" rx="2" />
      <path d="M16 3.5v4M13.6 5.6L16 8l2.4-2.4" opacity=".6" />
    </>
  ),
  pot: (
    <>
      <circle cx="16" cy="17" r="9" />
      <path d="M16 17l5-6.4" />
      <path d="M6.2 9.2A12.5 12.5 0 0 1 25.8 9.2" opacity=".55" strokeDasharray="1.5 3" />
    </>
  ),
  ultrasonic: (
    <>
      <rect x="2.5" y="9" width="27" height="14" rx="2" />
      <circle cx="10" cy="16" r="4.6" />
      <circle cx="22" cy="16" r="4.6" />
      <path d="M13 26.5v2M15 26.5v2M17 26.5v2M19 26.5v2" opacity=".6" />
    </>
  ),
  ldr: (
    <>
      <circle cx="17" cy="18" r="8.5" />
      <path d="M12.5 15h9l-9 3h9l-9 3h9" />
      <path d="M4 4l4.5 4.5M8.5 5.5v3h-3M10.5 2l3 3" opacity=".6" />
    </>
  ),
  dht: (
    <>
      <rect x="8.5" y="4" width="15" height="17" rx="1.5" />
      <path d="M12 8h0.1M16 8h0.1M20 8h0.1M12 12h0.1M16 12h0.1M20 12h0.1M12 16h0.1M16 16h0.1M20 16h0.1" strokeWidth="2.4" />
      <path d="M11.5 21v7M16 21v7M20.5 21v7" />
    </>
  ),
  servo: (
    <>
      <rect x="7" y="13" width="15" height="14" rx="1.5" />
      <path d="M3.5 17.5h22" />
      <circle cx="12.5" cy="9.5" r="3" />
      <path d="M14.8 7.6L26.5 3.6" strokeWidth="2.6" />
    </>
  ),
  motor: (
    <>
      <circle cx="11" cy="17" r="8.5" />
      <circle cx="11" cy="17" r="2.6" />
      <path d="M19.5 12.5h8.5v9h-8.5" />
      <path d="M11 8.5v3M11 22.5v3M2.5 17h3M16.5 17h3" opacity=".55" />
    </>
  ),
  l298n: (
    <>
      <rect x="4.5" y="4.5" width="23" height="23" rx="1.5" />
      <path d="M11 8v9M14 8v9M17 8v9M20 8v9" />
      <path d="M8 22h0.1M12 22h0.1M16 22h0.1M20 22h0.1M24 22h0.1" strokeWidth="2.6" />
    </>
  ),
  battery: (
    <>
      <rect x="3" y="9.5" width="23" height="13" rx="2" />
      <path d="M26 13.5h3v5h-3" />
      <path d="M7.5 16h4M9.5 14v4M17 16h4" />
    </>
  ),
  breadboard: (
    <>
      <rect x="3" y="6" width="26" height="20" rx="2" />
      <path d="M5 10h22M5 22h22" opacity=".45" />
      <path d="M5 16h22" strokeDasharray="2 2" opacity=".5" />
      <path d="M8 13h0.1M12 13h0.1M16 13h0.1M20 13h0.1M24 13h0.1M8 19h0.1M12 19h0.1M16 19h0.1M20 19h0.1M24 19h0.1" strokeWidth="2.2" />
    </>
  ),
};

type IconProps = { size?: number };
const ico = (children: React.ReactNode) =>
  function Icon({ size = 16 }: IconProps) {
    return (
      <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden {...S} strokeWidth={1.9}>
        {children}
      </svg>
    );
  };

export const IcPlay = ico(<path d="M7 4.5v15l12-7.5z" fill="currentColor" stroke="none" />);
export const IcStop = ico(<rect x="6" y="6" width="12" height="12" rx="1.5" fill="currentColor" stroke="none" />);
export const IcWand = ico(
  <>
    <path d="M5 19L16 8M14 6l4 4" />
    <path d="M18.5 3.5v3M17 5h3M6 5v2M5 6h2M19 14v2M18 15h2" />
  </>,
);
export const IcCut = ico(
  <>
    <circle cx="6" cy="7" r="2.6" />
    <circle cx="6" cy="17" r="2.6" />
    <path d="M8.2 8.4L20 17M8.2 15.6L20 7" />
  </>,
);
export const IcTop = ico(
  <>
    <rect x="4" y="4" width="16" height="16" rx="2" />
    <path d="M4 12h16M12 4v16" opacity=".6" />
  </>,
);
export const IcCube = ico(
  <>
    <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z" />
    <path d="M4 7.5l8 4.5 8-4.5M12 12v9" />
  </>,
);
export const IcFrame = ico(
  <>
    <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />
    <circle cx="12" cy="12" r="2.2" />
  </>,
);
export const IcSound = ico(
  <>
    <path d="M4 9.5v5h3.5L12 18V6L7.5 9.5z" />
    <path d="M15.5 9q2 3 0 6M18.3 6.5q4 5.5 0 11" />
  </>,
);
export const IcMute = ico(
  <>
    <path d="M4 9.5v5h3.5L12 18V6L7.5 9.5z" />
    <path d="M16 9.5l5 5M21 9.5l-5 5" />
  </>,
);
export const IcSun = ico(
  <>
    <circle cx="12" cy="12" r="3.8" />
    <path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3L7 7M17 17l1.7 1.7M18.7 5.3L17 7M7 17l-1.7 1.7" />
  </>,
);
export const IcMoon = ico(<path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z" />);
export const IcList = ico(<path d="M8 6h12M8 12h12M8 18h12M4 6h0.1M4 12h0.1M4 18h0.1" />);
export const IcRotate = ico(
  <>
    <path d="M19 12a7 7 0 1 1-2.6-5.4" />
    <path d="M19.5 3.5v4.5H15" />
  </>,
);
export const IcTrash = ico(<path d="M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13M10.5 10.5v6M13.5 10.5v6" />);
export const IcClose = ico(<path d="M6 6l12 12M18 6L6 18" />);
export const IcCheck = ico(<path d="M5 12.5l4.5 4.5L19 7.5" />);
export const IcEye = ico(
  <>
    <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
    <circle cx="12" cy="12" r="2.6" />
  </>,
);
export const IcSend = ico(<path d="M4 12l16-7-6 16-3-6.5z" />);
export const IcChip = ico(
  <>
    <rect x="7" y="7" width="10" height="10" rx="1.5" />
    <path d="M10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4" />
  </>,
);
export const IcFlag = ico(<path d="M6 21V4M6 5h11l-2.5 4L17 13H6" />);
