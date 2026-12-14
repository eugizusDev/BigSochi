// One simulation minute per second of active flight. This clock is separate
// from travel compression, the stopwatch and the calendar for daily awards.
export const solarHour = (start: number, seconds: number) => (start + seconds / 60) % 24;

const skies = {
  clear: { cover: .08, fog: 0, rain: 0, windX: 4, windZ: -7 },
  mist: { cover: .49, fog: .35, rain: 0, windX: 2, windZ: -4 },
  clouds: { cover: .78, fog: .16, rain: 0, windX: 8, windZ: -6 },
  rain: { cover: .98, fog: .54, rain: .92, windX: 12, windZ: -9 },
  fog: { cover: .68, fog: 1, rain: 0, windX: 1, windZ: -2 },
};

type Preset = keyof typeof skies;
const fronts: Preset[] = ['clear', 'clouds', 'rain', 'mist', 'clear', 'fog', 'mist'];

export function weatherAt(mode: Preset | 'auto', seconds = 0) {
  if (mode !== 'auto') return { ...skies[mode], preset: mode };
  const step = Math.floor(seconds / 75) % fronts.length;
  const from = fronts[step]!, to = fronts[(step + 1) % fronts.length]!;
  const a = skies[from], b = skies[to];
  // Hold each sky, then ease through the arriving front over forty seconds.
  const t = Math.max(0, (seconds % 75 - 35) / 40);
  const w = t * t * (3 - 2 * t);
  const blend = (key: keyof typeof a) => a[key] + (b[key] - a[key]) * w;
  return {
    cover: blend('cover'), fog: blend('fog'), rain: blend('rain'),
    windX: blend('windX'), windZ: blend('windZ'), preset: w < .5 ? from : to,
  };
}
