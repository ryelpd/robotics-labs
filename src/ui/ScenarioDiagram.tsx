// Ilustrasi cetak biru SVG dinamis untuk kartu pratinjau skenario di halaman beranda.
import { CATALOG, LED_COLORS, findPin } from '../lab/catalog';
import { footprint, pinWorld } from '../lab/geometry';
import type { Mission, MissionPart } from '../lab/missions';

const SIG_COLORS = ['#2b9be0', '#f59e0b', '#10b981', '#7457f0', '#ff7a1a', '#0b9bb0'];

function partGlyph(p: MissionPart) {
  const def = CATALOG[p.type];
  const [w, d] = def.size;
  const ox = def.offset?.[0] ?? 0;
  const oz = def.offset?.[1] ?? 0;
  const x0 = ox - w / 2;
  const y0 = oz - d / 2;

  switch (p.type) {
    case 'uno':
      return (
        <g>
          <rect x={x0} y={y0} width={w} height={d} rx={3} fill="#0e7490" stroke="#1d2350" strokeWidth={1.4} />
          <rect x={x0 - 2} y={-9} width={11} height={12} rx={1.5} fill="#cbd5e1" stroke="#1d2350" strokeWidth={1} />
          <rect x={x0 + 2} y={11} width={9} height={8} rx={1.5} fill="#1e293b" stroke="#1d2350" strokeWidth={1} />
          <rect x={-14} y={-25} width={44} height={4} rx={1} fill="#1e293b" />
          <rect x={-6} y={21} width={36} height={4} rx={1} fill="#1e293b" />
          <rect x={-4} y={-4} width={22} height={8} rx={1} fill="#1e293b" />
          <text x={8} y={12} textAnchor="middle" fontSize={7} fontWeight={700} fill="#fff" fontFamily="monospace">
            UNO
          </text>
        </g>
      );
    case 'esp32':
      return (
        <g>
          <rect x={x0} y={y0} width={w} height={d} rx={2.5} fill="#1e2430" stroke="#1d2350" strokeWidth={1.4} />
          <rect x={x0 - 1} y={-4.5} width={6} height={9} rx={1} fill="#cbd5e1" stroke="#1d2350" strokeWidth={0.9} />
          <rect x={6} y={-9} width={15} height={18} rx={1.5} fill="#cbd5e1" stroke="#1d2350" strokeWidth={1} />
          <path d="M23 -6h4v4h-2v4h2v4h-4" fill="none" stroke="#f59e0b" strokeWidth={1.1} />
          <rect x={-24} y={-13.5} width={38} height={2.5} rx={0.8} fill="#334155" />
          <rect x={-24} y={11} width={38} height={2.5} rx={0.8} fill="#334155" />
          <text x={13.5} y={2} textAnchor="middle" fontSize={5} fontWeight={700} fill="#1e293b" fontFamily="monospace">
            ESP32
          </text>
        </g>
      );
    case 'breadboard':
      return (
        <g>
          <rect x={x0} y={y0} width={w} height={d} rx={3} fill="#faf6ec" stroke="#1d2350" strokeWidth={1.4} />
          <line x1={x0 + 4} y1={-21.5} x2={x0 + w - 4} y2={-21.5} stroke="#2b9be0" strokeWidth={1.2} />
          <line x1={x0 + 4} y1={-19} x2={x0 + w - 4} y2={-19} stroke="#ef4444" strokeWidth={1.2} />
          <line x1={x0 + 4} y1={19} x2={x0 + w - 4} y2={19} stroke="#ef4444" strokeWidth={1.2} />
          <line x1={x0 + 4} y1={21.5} x2={x0 + w - 4} y2={21.5} stroke="#2b9be0" strokeWidth={1.2} />
          <line x1={x0 + 3} y1={0} x2={x0 + w - 3} y2={0} stroke="rgba(29,35,80,0.22)" strokeWidth={2} />
          {Array.from({ length: 10 }, (_, c) => (
            <g key={c}>
              <circle cx={-22.5 + c * 5} cy={-9} r={0.9} fill="#475569" />
              <circle cx={-22.5 + c * 5} cy={9} r={0.9} fill="#475569" />
            </g>
          ))}
        </g>
      );
    case 'lcd':
      return (
        <g>
          <rect x={x0} y={y0} width={w} height={d} rx={2.5} fill="#15803d" stroke="#1d2350" strokeWidth={1.4} />
          <rect x={-30} y={-12} width={62} height={24} rx={2} fill="#1d4ed8" stroke="#1d2350" strokeWidth={1.1} />
          <rect x={-24} y={-6} width={38} height={3.5} rx={1} fill="rgba(255,255,255,0.72)" />
          <rect x={-24} y={2} width={28} height={3.5} rx={1} fill="rgba(255,255,255,0.55)" />
        </g>
      );
    case 'oled':
      return (
        <g>
          <rect x={x0} y={y0} width={w} height={d} rx={2.5} fill="#1d4ed8" stroke="#1d2350" strokeWidth={1.4} />
          <rect x={-14} y={-7} width={28} height={18} rx={1.5} fill="#0f172a" stroke="#1d2350" strokeWidth={1} />
          <path d="M-10 3l4-4 4 3 5-5 5 4" fill="none" stroke="#67e8f9" strokeWidth={1.4} strokeLinecap="round" />
        </g>
      );
    case 'seg7':
      return (
        <g>
          <rect x={x0} y={y0} width={w} height={d} rx={2} fill="#1d4ed8" stroke="#1d2350" strokeWidth={1.4} />
          <rect x={-14} y={-8} width={30} height={16} rx={1.5} fill="#111827" />
          <text x={1} y={3} textAnchor="middle" fontSize={9.5} fontWeight={700} fill="#ef4444" fontFamily="monospace">
            88:88
          </text>
        </g>
      );
    case 'neopixel': {
      const cols = ['#ff3b30', '#ff9500', '#ffcc00', '#34c759', '#00c7be', '#30b0c7', '#007aff', '#5856d6', '#af52de', '#ff2d55', '#ff6482', '#ffd60a'];
      return (
        <g>
          <circle cx={0} cy={0} r={18} fill="#1e2430" stroke="#1d2350" strokeWidth={1.4} />
          <circle cx={0} cy={0} r={9.5} fill="#fffaf0" stroke="#1d2350" strokeWidth={1.2} />
          {cols.map((c, i) => {
            const a = (i / 12) * Math.PI * 2;
            return <circle key={i} cx={Math.cos(a) * 14} cy={Math.sin(a) * 14} r={2} fill={c} stroke="#1d2350" strokeWidth={0.6} />;
          })}
        </g>
      );
    }
    case 'keypad':
      return (
        <g>
          <rect x={x0} y={y0} width={w} height={d} rx={3} fill="#1e2430" stroke="#1d2350" strokeWidth={1.4} />
          {Array.from({ length: 16 }, (_, i) => {
            const r = Math.floor(i / 4);
            const c = i % 4;
            const fill = c === 3 ? '#2b9be0' : r === 3 && c !== 1 ? '#ef4444' : '#334155';
            return <rect key={i} x={-26 + c * 14} y={-32 + r * 15} width={11} height={11} rx={2} fill={fill} stroke="#0f172a" strokeWidth={0.8} />;
          })}
        </g>
      );
    case 'pir':
      return (
        <g>
          <rect x={x0} y={y0} width={w} height={d} rx={2.5} fill="#15803d" stroke="#1d2350" strokeWidth={1.4} />
          <circle cx={2} cy={0} r={11} fill="#f8fafc" stroke="#1d2350" strokeWidth={1.2} />
          <circle cx={2} cy={0} r={6} fill="none" stroke="rgba(29,35,80,0.22)" strokeWidth={1} strokeDasharray="3 2" />
        </g>
      );
    case 'ir':
      return (
        <g>
          <rect x={x0} y={y0} width={w} height={d} rx={2} fill="#1d4ed8" stroke="#1d2350" strokeWidth={1.3} />
          <circle cx={9} cy={-3.2} r={2.4} fill="#1e293b" stroke="#0f172a" strokeWidth={0.8} />
          <circle cx={9} cy={3.2} r={2.4} fill="#38bdf8" stroke="#0f172a" strokeWidth={0.8} />
          <rect x={-3} y={-3} width={5} height={6} rx={1} fill="#f8fafc" stroke="#1d2350" strokeWidth={0.8} />
        </g>
      );
    case 'joystick':
      return (
        <g>
          <rect x={x0} y={y0} width={w} height={d} rx={3} fill="#1e2430" stroke="#1d2350" strokeWidth={1.4} />
          <rect x={-7} y={-8} width={16} height={16} rx={2} fill="#94a3b8" stroke="#1d2350" strokeWidth={1} />
          <circle cx={1} cy={0} r={7.5} fill="#334155" stroke="#0f172a" strokeWidth={1.2} />
          <circle cx={1} cy={0} r={2.5} fill="#64748b" />
        </g>
      );
    case 'soil':
      return (
        <g>
          <rect x={-7} y={-22} width={14} height={9} rx={1.5} fill="#1d4ed8" stroke="#1d2350" strokeWidth={1.1} />
          <circle cx={0} cy={4} r={19} fill="#c26a46" stroke="#1d2350" strokeWidth={1.4} />
          <circle cx={0} cy={4} r={15.5} fill="#6b442a" stroke="#1d2350" strokeWidth={0.9} />
          <ellipse cx={-6} cy={4} rx={5.5} ry={3} transform="rotate(-25 -6 4)" fill="#22c55e" stroke="#1d2350" strokeWidth={0.9} />
          <ellipse cx={6} cy={4} rx={5.5} ry={3} transform="rotate(25 6 4)" fill="#22c55e" stroke="#1d2350" strokeWidth={0.9} />
          <circle cx={0} cy={4} r={4.5} fill="#ff5a79" stroke="#1d2350" strokeWidth={0.9} />
          <circle cx={0} cy={4} r={1.8} fill="#ffc93c" />
        </g>
      );
    case 'pump':
      return (
        <g>
          <rect x={x0} y={-8} width={10} height={16} rx={1.5} fill="#1e2430" stroke="#1d2350" strokeWidth={1.1} />
          <circle cx={4} cy={0} r={13} fill="#f8fafc" stroke="#1d2350" strokeWidth={1.4} />
          <circle cx={4} cy={0} r={7} fill="#2b9be0" stroke="#1d2350" strokeWidth={1.1} />
          <rect x={12} y={-3} width={8} height={6} rx={1.5} fill="#38bdf8" stroke="#1d2350" strokeWidth={1} />
        </g>
      );
    case 'relay':
      return (
        <g>
          <rect x={x0} y={y0} width={w} height={d} rx={2} fill="#0f766e" stroke="#1d2350" strokeWidth={1.4} />
          <rect x={-9} y={-8} width={19} height={16} rx={1.5} fill="#2563eb" stroke="#1d2350" strokeWidth={1.1} />
          <rect x={14} y={-9} width={7} height={18} rx={1} fill="#16a34a" stroke="#1d2350" strokeWidth={1} />
        </g>
      );
    case 'l298n':
      return (
        <g>
          <rect x={x0} y={y0} width={w} height={d} rx={2.5} fill="#1e2430" stroke="#1d2350" strokeWidth={1.4} />
          <rect x={-12} y={-15} width={24} height={18} rx={1.5} fill="#94a3b8" stroke="#1d2350" strokeWidth={1} />
          <rect x={-21} y={-7} width={6} height={14} rx={1} fill="#2563eb" />
          <rect x={15} y={-7} width={6} height={14} rx={1} fill="#2563eb" />
          <text x={0} y={13} textAnchor="middle" fontSize={6} fontWeight={700} fill="#fff" fontFamily="monospace">
            L298N
          </text>
        </g>
      );
    case 'motor':
      return (
        <g>
          <rect x={-16} y={-11} width={64} height={22} rx={3} fill="#eab308" stroke="#1d2350" strokeWidth={1.3} />
          <rect x={-46} y={-36} width={22} height={72} rx={5} fill="#1e293b" stroke="#1d2350" strokeWidth={1.4} />
          <circle cx={-35} cy={0} r={6} fill="#facc15" stroke="#1d2350" strokeWidth={1} />
        </g>
      );
    case 'servo':
      return (
        <g>
          <rect x={-14} y={-11} width={28} height={22} rx={2} fill="#2563eb" stroke="#1d2350" strokeWidth={1.3} />
          <circle cx={0} cy={0} r={5.5} fill="#f8fafc" stroke="#1d2350" strokeWidth={1.1} />
          <rect x={-2} y={-2} width={24} height={4} rx={2} fill="#f8fafc" stroke="#1d2350" strokeWidth={1} />
        </g>
      );
    case 'ultrasonic':
      return (
        <g>
          <rect x={x0} y={y0} width={w} height={d} rx={2.5} fill="#1d4ed8" stroke="#1d2350" strokeWidth={1.4} />
          <circle cx={-12} cy={2} r={8.5} fill="#cbd5e1" stroke="#1d2350" strokeWidth={1.2} />
          <circle cx={12} cy={2} r={8.5} fill="#cbd5e1" stroke="#1d2350" strokeWidth={1.2} />
          <circle cx={-12} cy={2} r={4.5} fill="#334155" />
          <circle cx={12} cy={2} r={4.5} fill="#334155" />
        </g>
      );
    case 'battery':
      return (
        <g>
          <rect x={x0} y={y0} width={w} height={d} rx={3} fill="#1e2430" stroke="#1d2350" strokeWidth={1.4} />
          {[-18, -6, 6, 18].map((dy, i) => (
            <rect key={i} x={-32} y={dy - 4.5} width={56} height={9} rx={2} fill="#f59e0b" stroke="#1d2350" strokeWidth={0.9} />
          ))}
        </g>
      );
    case 'led': {
      const hex = LED_COLORS[p.props?.color ?? 'red']?.hex ?? '#ff2a1a';
      return (
        <g>
          <rect x={x0} y={y0} width={w} height={d} rx={2} fill="#1e2430" stroke="#1d2350" strokeWidth={1.2} />
          <circle cx={3} cy={0} r={5} fill={hex} stroke="#1d2350" strokeWidth={1.1} />
        </g>
      );
    }
    case 'rgb':
      return (
        <g>
          <rect x={x0} y={y0} width={w} height={d} rx={2} fill="#1e2430" stroke="#1d2350" strokeWidth={1.2} />
          <circle cx={3} cy={0} r={5.5} fill="#e0f2fe" stroke="#1d2350" strokeWidth={1.1} />
          <circle cx={1.5} cy={-1} r={1.6} fill="#ef4444" />
          <circle cx={4.5} cy={-1} r={1.6} fill="#22c55e" />
          <circle cx={3} cy={2} r={1.6} fill="#3b82f6" />
        </g>
      );
    case 'buzzer':
      return (
        <g>
          <rect x={x0} y={y0} width={w} height={d} rx={2} fill="#1e2430" stroke="#1d2350" strokeWidth={1.2} />
          <circle cx={3} cy={0} r={6.5} fill="#334155" stroke="#1d2350" strokeWidth={1.1} />
          <circle cx={3} cy={0} r={2} fill="#cbd5e1" />
        </g>
      );
    case 'button':
      return (
        <g>
          <rect x={x0} y={y0} width={w} height={d} rx={2} fill="#1e2430" stroke="#1d2350" strokeWidth={1.2} />
          <rect x={-3} y={-5.5} width={11} height={11} rx={2} fill="#ef4444" stroke="#1d2350" strokeWidth={1.1} />
        </g>
      );
    case 'pot':
      return (
        <g>
          <rect x={x0} y={y0} width={w} height={d} rx={2} fill="#0e7490" stroke="#1d2350" strokeWidth={1.2} />
          <circle cx={3} cy={0} r={6.5} fill="#1e293b" stroke="#1d2350" strokeWidth={1.1} />
          <line x1={3} y1={0} x2={7} y2={-4} stroke="#facc15" strokeWidth={1.8} strokeLinecap="round" />
        </g>
      );
    case 'ldr':
      return (
        <g>
          <rect x={x0} y={y0} width={w} height={d} rx={2} fill="#1d4ed8" stroke="#1d2350" strokeWidth={1.2} />
          <circle cx={6} cy={0} r={5} fill="#fed7aa" stroke="#1d2350" strokeWidth={1} />
          <path d="M3 -1.5h6l-6 3h6" fill="none" stroke="#c2410c" strokeWidth={1.1} />
        </g>
      );
    case 'dht':
      return (
        <g>
          <rect x={x0} y={y0} width={w} height={d} rx={2} fill="#0e7490" stroke="#1d2350" strokeWidth={1.2} />
          <rect x={-3} y={-6} width={14} height={12} rx={1.5} fill="#38bdf8" stroke="#1d2350" strokeWidth={1} />
        </g>
      );
    case 'resistor':
      return (
        <g>
          <rect x={x0} y={y0} width={w} height={d} rx={2} fill="#f3efe4" stroke="#1d2350" strokeWidth={1.1} />
          <rect x={-6} y={-2.5} width={12} height={5} rx={2} fill="#e0c898" stroke="#1d2350" strokeWidth={0.8} />
        </g>
      );
    case 'ledbare':
    case 'lamp':
    case 'switch':
    case 'pushbtn':
    case 'capacitor':
    case 'diode':
    case 'ldrbare':
      return (
        <g>
          <rect x={x0} y={y0} width={w} height={d} rx={2} fill="#f3efe4" stroke="#1d2350" strokeWidth={1.1} />
          <circle cx={0} cy={0} r={Math.min(w, d) / 3.2} fill={p.type === 'ledbare' ? '#ef4444' : p.type === 'lamp' ? '#fde68a' : p.type === 'capacitor' ? '#1d4ed8' : '#334155'} stroke="#1d2350" strokeWidth={0.8} />
        </g>
      );
    case 'cellpack':
      return (
        <g>
          <rect x={x0} y={y0} width={w} height={d} rx={2} fill="#1f2937" stroke="#1d2350" strokeWidth={1.2} />
          <rect x={x0 + 4} y={-4} width={w - 8} height={8} rx={2} fill="#2a7d3c" />
        </g>
      );
    case 'multimeter':
      return (
        <g>
          <rect x={x0} y={y0} width={w} height={d} rx={4} fill="#f2c21c" stroke="#1d2350" strokeWidth={1.4} />
          <rect x={x0 + 5} y={y0 + 6} width={w - 10} height={20} rx={2} fill="#b9c7a8" stroke="#1d2350" strokeWidth={0.8} />
          <circle cx={0} cy={6} r={10} fill="#24262a" />
        </g>
      );
    case 'sr595':
      return (
        <g>
          <rect x={x0} y={y0} width={w} height={d} rx={2} fill="#1d4ed8" stroke="#1d2350" strokeWidth={1.2} />
          <rect x={-8} y={-6} width={14} height={8} rx={1} fill="#111827" />
          {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
            <circle key={i} cx={-13 + i * 4.4} cy={7} r={1.6} fill="#ef4444" stroke="#1d2350" strokeWidth={0.6} />
          ))}
        </g>
      );
    case 'photogate':
      return (
        <g>
          <rect x={x0} y={y0} width={w} height={d} rx={2} fill="#14532d" stroke="#1d2350" strokeWidth={1.2} />
          <path d="M-4 -10h20v20h-20v-6h14v-8h-14z" fill="#1e293b" stroke="#1d2350" strokeWidth={1} />
          <line x1={0} y1={0} x2={10} y2={0} stroke="#ef4444" strokeWidth={1} strokeDasharray="1.5 1.5" />
        </g>
      );
    case 'freefall':
      return (
        <g>
          <rect x={x0} y={y0} width={w} height={d} rx={3} fill="#334155" stroke="#1d2350" strokeWidth={1.4} />
          <circle cx={0} cy={0} r={9} fill="#cfe8ff" stroke="#1d2350" strokeWidth={1.2} />
          <circle cx={0} cy={0} r={3.5} fill="#94a3b8" stroke="#1d2350" strokeWidth={0.8} />
          <circle cx={22} cy={-18} r={3} fill="#cbd5e1" stroke="#1d2350" strokeWidth={0.8} />
        </g>
      );
    case 'pendulum':
      return (
        <g>
          <rect x={x0} y={y0} width={w} height={d} rx={3} fill="#334155" stroke="#1d2350" strokeWidth={1.4} />
          <line x1={0} y1={-6} x2={14} y2={-6} stroke="#efe9dc" strokeWidth={1.2} />
          <circle cx={14} cy={-6} r={5} fill="#d9a441" stroke="#1d2350" strokeWidth={1} />
          <circle cx={30} cy={-20} r={3} fill="#cbd5e1" stroke="#1d2350" strokeWidth={0.8} />
        </g>
      );
    case 'optbench':
      return (
        <g>
          <rect x={x0} y={y0} width={w} height={d} rx={3} fill="#e2e8f0" stroke="#1d2350" strokeWidth={1.4} />
          <rect x={-94} y={-4} width={204} height={8} rx={1.5} fill="#94a3b8" stroke="#1d2350" strokeWidth={0.8} />
          <circle cx={-84} cy={0} r={7} fill="#fde68a" stroke="#1d2350" strokeWidth={1} />
          <rect x={-48} y={-7} width={9} height={14} rx={1.5} fill="#1e293b" />
        </g>
      );
    case 'touchpad':
      return (
        <g>
          <rect x={x0} y={y0} width={w} height={d} rx={2} fill="#14532d" stroke="#1d2350" strokeWidth={1.2} />
          <circle cx={3} cy={-1} r={8} fill="#d9a441" stroke="#1d2350" strokeWidth={1} />
        </g>
      );
    case 'mq2':
      return (
        <g>
          <rect x={x0} y={y0} width={w} height={d} rx={2} fill="#1d3f8f" stroke="#1d2350" strokeWidth={1.4} />
          <circle cx={5} cy={0} r={9.5} fill="#cbd5e1" stroke="#1d2350" strokeWidth={1.2} />
          <circle cx={5} cy={0} r={6} fill="none" stroke="#64748b" strokeWidth={0.8} strokeDasharray="1.2 1.2" />
        </g>
      );
    case 'rain':
      return (
        <g>
          <rect x={-29} y={-11} width={12} height={22} rx={1.5} fill="#1d3f8f" stroke="#1d2350" strokeWidth={1.2} />
          <rect x={-8} y={-15} width={44} height={30} rx={2} fill="#18325f" stroke="#1d2350" strokeWidth={1.4} />
          {[-10, -5, 0, 5, 10].map((y) => (
            <line key={y} x1={-5} y1={y} x2={33} y2={y} stroke="#e2e8f0" strokeWidth={1.1} />
          ))}
        </g>
      );
    case 'rfid':
      return (
        <g>
          <rect x={x0} y={y0} width={w} height={d} rx={2} fill="#1d4fa8" stroke="#1d2350" strokeWidth={1.4} />
          <rect x={-4} y={-15} width={32} height={28} rx={2} fill="none" stroke="#f2c21c" strokeWidth={1.2} />
          <rect x={0} y={-11} width={24} height={20} rx={2} fill="none" stroke="#f2c21c" strokeWidth={1} />
        </g>
      );
    case 'hx711':
      return (
        <g>
          <rect x={-38} y={-12} width={14} height={24} rx={1.5} fill="#0f6b3a" stroke="#1d2350" strokeWidth={1.2} />
          <rect x={-5} y={-15} width={54} height={30} rx={2} fill="#334155" stroke="#1d2350" strokeWidth={1.2} />
          <circle cx={24} cy={0} r={18} fill="#f1f5f9" stroke="#1d2350" strokeWidth={1.4} />
          <text x={24} y={3} textAnchor="middle" fontSize={7} fontWeight={700} fill="#1d2350" fontFamily="monospace">g</text>
        </g>
      );
    case 'stepper':
      return (
        <g>
          <rect x={-30} y={-17} width={32} height={34} rx={2} fill="#0f6b3a" stroke="#1d2350" strokeWidth={1.4} />
          <circle cx={26} cy={0} r={14} fill="#cbd5e1" stroke="#1d2350" strokeWidth={1.4} />
          <circle cx={26} cy={4} r={2.5} fill="#e9b949" stroke="#1d2350" strokeWidth={0.8} />
          {[0, 1, 2, 3].map((i) => (
            <circle key={i} cx={-14 + i * 3} cy={-10} r={1.1} fill="#ef4444" />
          ))}
        </g>
      );
    // ── paket sekolah ──
    case 'pulse':
      return (
        <g>
          <rect x={-19} y={-6} width={8} height={12} rx={1} fill="#1f2937" stroke="#1d2350" strokeWidth={1} />
          <line x1={-11} y1={0} x2={-1} y2={0} stroke="#7c3aed" strokeWidth={2.4} />
          <circle cx={7} cy={0} r={8.5} fill="#6b21a8" stroke="#1d2350" strokeWidth={1.3} />
          <path d="M1 0h3l1.6-3.4 2.2 6 1.6-2.6h3" fill="none" stroke="#fda4af" strokeWidth={1.2} />
        </g>
      );
    case 'ph':
    case 'tds':
      return (
        <g>
          <rect x={p.type === 'ph' ? -23 : -21.5} y={p.type === 'ph' ? -11 : -9} width={p.type === 'ph' ? 30 : 26} height={p.type === 'ph' ? 22 : 18} rx={2} fill="#1d4ed8" stroke="#1d2350" strokeWidth={1.3} />
          <circle cx={p.type === 'ph' ? 32 : 27} cy={0} r={12} fill="#dbeafe" stroke="#1d2350" strokeWidth={1.3} />
          <circle cx={p.type === 'ph' ? 32 : 27} cy={0} r={3} fill="#1c1c1f" />
          <text x={p.type === 'ph' ? -8 : -8.5} y={3} textAnchor="middle" fontSize={7} fontWeight={700} fill="#fff" fontFamily="monospace">
            {p.type === 'ph' ? 'pH' : 'TDS'}
          </text>
        </g>
      );
    case 'solar':
      return (
        <g>
          <rect x={-34} y={-11} width={12} height={22} rx={1.5} fill="#14532d" stroke="#1d2350" strokeWidth={1.1} />
          <rect x={-15} y={-23} width={64} height={46} rx={2} fill="#1e3a8a" stroke="#1d2350" strokeWidth={1.4} />
          {[1, 2, 3].map((i) => <line key={`v${i}`} x1={-15 + i * 16} y1={-23} x2={-15 + i * 16} y2={23} stroke="#cbd5e1" strokeWidth={0.8} />)}
          {[1, 2].map((i) => <line key={`h${i}`} x1={-15} y1={-23 + i * 15.3} x2={49} y2={-23 + i * 15.3} stroke="#cbd5e1" strokeWidth={0.8} />)}
        </g>
      );
    case 'rtc':
      return (
        <g>
          <rect x={x0} y={y0} width={w} height={d} rx={2} fill="#1d4ed8" stroke="#1d2350" strokeWidth={1.3} />
          <circle cx={9} cy={4} r={9.5} fill="#cfd3d8" stroke="#1d2350" strokeWidth={1.1} />
          <rect x={-2} y={-8} width={10} height={6} rx={0.8} fill="#18191b" />
          <text x={9} y={7} textAnchor="middle" fontSize={5} fontWeight={700} fill="#1d2350" fontFamily="monospace">CR2032</text>
        </g>
      );
    case 'mic':
      return (
        <g>
          <rect x={-19} y={-8} width={34} height={16} rx={1.5} fill="#b91c1c" stroke="#1d2350" strokeWidth={1.3} />
          <circle cx={19} cy={0} r={5} fill="#c8ccd2" stroke="#1d2350" strokeWidth={1.1} />
          <path d="M26 -5q4 5 0 10M29 -8q6 8 0 16" fill="none" stroke="#2b9be0" strokeWidth={1.1} />
        </g>
      );
    default:
      return <rect x={x0} y={y0} width={w} height={d} rx={2} fill="#fff" stroke="#1d2350" strokeWidth={1.2} />;
  }
}

export function ScenarioDiagram({ mission }: { mission: Mission }) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (const p of mission.parts) {
    const r = footprint(p.type, { x: p.x, z: p.z, rot: p.rot ?? 0 }, 20);
    if (r.x0 < minX) minX = r.x0;
    if (r.x1 > maxX) maxX = r.x1;
    if (r.z0 < minZ) minZ = r.z0;
    if (r.z1 > maxZ) maxZ = r.z1;
  }

  if (!Number.isFinite(minX)) {
    minX = -110;
    maxX = 110;
    minZ = -70;
    maxZ = 70;
  }

  const vw = Math.max(160, maxX - minX);
  const vh = Math.max(110, maxZ - minZ);
  const partMap = new Map(mission.parts.map((p) => [p.id, p]));

  return (
    <svg
      className="blueprint-svg"
      viewBox={`${minX} ${minZ} ${vw} ${vh}`}
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label={`Diagram rangkaian ${mission.title}`}
    >
      <rect
        x={minX + 4}
        y={minZ + 4}
        width={vw - 8}
        height={vh - 8}
        rx={8}
        fill="#eaf3ea"
        stroke="rgba(29, 35, 80, 0.24)"
        strokeWidth={1.2}
        strokeDasharray="5 4"
      />

      {/* Komponen */}
      {mission.parts.map((p) => (
        <g key={p.id} transform={`translate(${p.x}, ${p.z}) rotate(${-(p.rot ?? 0)})`}>
          {partGlyph(p)}
        </g>
      ))}

      {/* Kabel jumper */}
      {mission.wires.map((w, i) => {
        const [aid, apinId] = w.a.split('.');
        const [bid, bpinId] = w.b.split('.');
        const pa = partMap.get(aid);
        const pb = partMap.get(bid);
        if (!pa || !pb) return null;
        const pinA = findPin(pa.type, apinId);
        const pinB = findPin(pb.type, bpinId);
        if (!pinA || !pinB) return null;

        const wa = pinWorld({ x: pa.x, z: pa.z, rot: pa.rot ?? 0 }, pinA).p;
        const wb = pinWorld({ x: pb.x, z: pb.z, rot: pb.rot ?? 0 }, pinB).p;

        const color =
          pinA.role === 'gnd' || pinB.role === 'gnd'
            ? '#1d2350'
            : pinA.role === 'power' || pinB.role === 'power'
              ? '#e11d48'
              : SIG_COLORS[i % SIG_COLORS.length];

        const dx = wb[0] - wa[0];
        const dz = wb[2] - wa[2];
        const len = Math.hypot(dx, dz) || 1;
        const bend = ((i % 3) - 1) * 12 + (i % 2 === 0 ? 10 : -10);
        const cx = (wa[0] + wb[0]) / 2 + (-dz / len) * bend;
        const cz = (wa[2] + wb[2]) / 2 + (dx / len) * bend;

        return (
          <g key={`${w.a}-${w.b}-${i}`}>
            <path
              d={`M ${wa[0]} ${wa[2]} Q ${cx} ${cz} ${wb[0]} ${wb[2]}`}
              fill="none"
              stroke={color}
              strokeWidth={2}
              strokeLinecap="round"
              opacity={0.9}
            />
            <circle cx={wa[0]} cy={wa[2]} r={2.4} fill={color} stroke="#fff" strokeWidth={0.8} />
            <circle cx={wb[0]} cy={wb[2]} r={2.4} fill={color} stroke="#fff" strokeWidth={0.8} />
          </g>
        );
      })}
    </svg>
  );
}
