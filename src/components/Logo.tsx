const CELLS: { x: number; y: number; fill: string }[] = [
  { x: 20, y: 20, fill: '#e7e4df' },
  { x: 42, y: 20, fill: '#e7e4df' },
  { x: 64, y: 20, fill: '#e8782e' },
  { x: 20, y: 42, fill: '#e7e4df' },
  { x: 42, y: 42, fill: '#4f4fc9' },
  { x: 64, y: 42, fill: '#4f4fc9' },
  { x: 20, y: 64, fill: '#4f4fc9' },
  { x: 42, y: 64, fill: '#4f4fc9' },
  { x: 64, y: 64, fill: '#4f4fc9' },
]

export function LogoMark({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
      <rect x="0.75" y="0.75" width="98.5" height="98.5" rx="21.5" fill="#fff" stroke="#ddd9d2" strokeWidth="1.5" />
      {CELLS.map((cell) => (
        <rect key={`${cell.x}-${cell.y}`} x={cell.x} y={cell.y} width="16" height="16" rx="5" fill={cell.fill} />
      ))}
    </svg>
  )
}

export function Logo() {
  return (
    <div className="logo">
      <LogoMark />
      <span className="logo-wordmark">my life</span>
    </div>
  )
}
