import { polygonArea, type PlanDocument } from '@aih/shared';

export function Minimap({
  plan,
  player,
  floor,
  yaw,
}: {
  plan: PlanDocument;
  player: { x: number; z: number };
  floor: number;
  yaw: number;
}) {
  const w = Math.max(4, plan.plot.width);
  const d = Math.max(4, plan.plot.depth);
  const viewAngle = (-yaw * 180) / Math.PI - 90;

  return (
    <div className="glass rounded-2xl p-2.5 w-44 shadow-xl">
      <div className="flex items-center justify-between text-[10px] text-mute mb-1.5 px-1">
        <span>Floor {floor + 1}</span>
        <span>{plan.plot.width.toFixed(0)}×{plan.plot.depth.toFixed(0)}m</span>
      </div>
      <svg viewBox={`-0.8 -0.8 ${w + 1.6} ${d + 1.6}`} className="w-full h-36 rounded-xl bg-[#070b14]/90 border border-line">
        {plan.rooms
          .filter((r) => r.floor === floor)
          .map((r) => {
            void polygonArea(r.polygon);
            return (
              <polygon
                key={r.id}
                points={r.polygon.map((p) => `${p.x},${p.y}`).join(' ')}
                fill="rgba(232,184,109,0.12)"
                stroke="rgba(255,255,255,0.35)"
                strokeWidth={0.08}
              />
            );
          })}
        {/* Player view cone */}
        <g transform={`translate(${player.x}, ${player.z}) rotate(${viewAngle})`}>
          <polygon points="0,0 1.4,-0.7 1.4,0.7" fill="rgba(46,230,214,0.35)" />
          <circle r={0.28} fill="#2EE6D6" stroke="#070B14" strokeWidth={0.08} />
        </g>
      </svg>
    </div>
  );
}
