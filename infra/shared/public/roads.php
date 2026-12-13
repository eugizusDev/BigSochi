<?php
declare(strict_types=1);

// Binary format in ExportGraph.java: big endian, microdegrees, centimetres, ms.
final class RoadNetwork
{
    private string $network;
    private string $shapes;
    private int $nodes;
    private int $edgeTable;
    private array $snapped = [];
    private string $core = '';

    public function __construct(private readonly string $mode)
    {
        if (!in_array($mode, ['foot', 'car', 'bike'], true)) {
            throw new InvalidArgumentException();
        }
        $this->network = file_get_contents(__DIR__ . "/atlas/$mode.net");
        $this->shapes = file_get_contents(__DIR__ . '/atlas/shapes.bin');
        $this->nodes = unpack('N', $this->network)[1];
        $this->edgeTable = 4 + 16 * $this->nodes;
        // A rolling deployment can briefly serve different graph and mask versions.
        $file = __DIR__ . "/atlas/$mode.core";
        if (is_file($file)) {
            $mask = file_get_contents($file);
            if (strlen($mask) === $this->nodes + 32 && substr($mask, 0, 32) === hash('sha256', $this->network, true)) {
                $this->core = substr($mask, 32);
            }
        }
    }

    private static function coordinate(string $data, int $offset): array
    {
        $p = unpack('Nlon/Nlat/nz', $data, $offset);
        return [$p['lon'] / 1e6, $p['lat'] / 1e6, $p['z'] - 1000];
    }

    private function point(int $node): array
    {
        return self::coordinate($this->network, 4 + 16 * $node);
    }

    private function nearest(array $p, bool $main = false): ?int
    {
        $x = (int)round($p['lng'] * 1e6);
        $y = (int)round($p['lat'] * 1e6);
        $key = "$x:$y";
        if (isset($this->snapped[$key])) return $this->snapped[$key][(int)$main];
        $best = $bestMain = 1500 ** 2;
        $id = $mainId = null;
        for ($i = 0, $offset = 4; $i < $this->nodes; ++$i, $offset += 16) {
            $v = unpack('Nx/Ny/x6/nout', $this->network, $offset);
            if ($v['out'] === 0 || abs($x - $v['x']) > 19000 || abs($y - $v['y']) > 13600) continue;
            $d = (($x - $v['x']) * 0.0805) ** 2 + (($y - $v['y']) * 0.11113) ** 2;
            if ($d < $best) {
                $best = $d;
                $id = $i;
            }
            if ($d < $bestMain && $this->core !== '' && $this->core[$i] === "\x01") {
                $bestMain = $d;
                $mainId = $i;
            }
        }
        $this->snapped[$key] = [$id, $mainId];
        return $main ? $mainId : $id;
    }

    // Keep duration and routing weight separate (e.g. gradient and trail penalties).
    private function walk(int $start, ?int $finish, int $budget = 0): array
    {
        $queue = new SplPriorityQueue();
        $queue->setExtractFlags(SplPriorityQueue::EXTR_BOTH);
        $queue->insert($start, 0);
        $dist = [$start => 0];
        $prev = [];
        while (!$queue->isEmpty()) {
            ['data' => $node, 'priority' => $priority] = $queue->extract();
            $cost = -$priority;
            if ($cost !== $dist[$node]) continue;
            if ($node === $finish) break;
            $info = unpack('Nfirst/ncount', $this->network, 14 + 16 * $node);
            $offset = $this->edgeTable + $info['first'] * 20;
            for ($n = 0; $n < $info['count']; ++$n, $offset += 20) {
                $edge = unpack('Nto/x4/Ntime/Nweight', $this->network, $offset);
                $to = $edge['to'];
                $next = $cost + ($budget ? $edge['time'] : $edge['weight']);
                if ($budget && $next > $budget) continue;
                if ($next >= ($dist[$to] ?? PHP_INT_MAX)) continue;
                $dist[$to] = $next;
                if (!$budget) $prev[$to] = ($node << 32) | $offset;
                $queue->insert($to, -$next);
            }
        }
        if ($budget) return $dist;
        $path = [];
        for ($node = $finish; $node !== $start; $node = $prev[$node] >> 32) {
            if (!isset($prev[$node])) return [];
            $path[] = $prev[$node] & 0xffffffff;
        }
        return array_reverse($path);
    }

    private function shape(int $key): array
    {
        $offset = $key >> 1;
        $count = unpack('n', $this->shapes, $offset)[1];
        $points = [];
        for ($i = 0; $i < $count; ++$i) {
            $points[] = self::coordinate($this->shapes, $offset + 2 + $i * 10);
        }
        return $key & 1 ? array_reverse($points) : $points;
    }

    public function route(array $points): ?array
    {
        $ids = array_map($this->nearest(...), $points);
        if (in_array(null, $ids, true)) return null;
        // Keep local routes within parks. For a through trip, a disconnected
        // service lane may be closer than the accessible entrance.
        $route = $this->between($ids);
        if ($route !== null || $this->core === '' || count(array_unique($ids)) < 2) return $route;
        $main = array_map(fn($p) => $this->nearest($p, true), $points);
        if ($main === $ids || in_array(null, $main, true)) return null;
        return $this->between($main);
    }

    private function between(array $ids): ?array
    {
        $line = [$this->point($ids[0])];
        $ms = $cm = 0;
        $stops = [0];
        for ($i = 1; $i < count($ids); ++$i) {
            $path = $this->walk($ids[$i - 1], $ids[$i]);
            if (!$path && $ids[$i - 1] !== $ids[$i]) return null;
            foreach ($path as $offset) {
                $e = unpack('Nto/Ncm/Nms/x4/Nshape', $this->network, $offset);
                $ms += $e['ms'];
                $cm += $e['cm'];
                foreach ($this->shape($e['shape']) as $p) $line[] = $p;
                $line[] = $this->point($e['to']);
            }
            $stops[] = count($line) - 1;
        }
        if ($cm === 0) return null;
        return self::profile($line, $cm / 100) + [
            'mode' => $this->mode, 'distanceM' => $cm / 100, 'durationS' => $ms / 1000,
            'stopIndices' => $stops,
        ];
    }

    private static function profile(array $line, float $distance): array
    {
        $up = $down = $s = 0;
        $coordinates = $samples = [];
        $last = $line[0];
        foreach ($line as $p) {
            $s += hypot(($p[0] - $last[0]) * 80500, ($p[1] - $last[1]) * 111130);
            $up += max(0, $p[2] - $last[2]);
            $down += max(0, $last[2] - $p[2]);
            $coordinates[] = [$p[0], $p[1]];
            $samples[] = [$s, $p[2]];
            $last = $p;
        }
        $profile = [];
        foreach ($samples as [$at, $height]) {
            $progress = $at / max(0.001, $s);
            $profile[] = ['distanceM' => $progress * $distance, 'elevationM' => $height, 'progress' => $progress];
        }
        return ['geometry' => ['type' => 'LineString', 'coordinates' => $coordinates],
            'profile' => $profile, 'ascentM' => $up, 'descentM' => $down];
    }

    // An overview envelope of reachable road junctions, not a property boundary.
    public function reach(array $center, int $seconds): ?array
    {
        $start = $this->nearest($center);
        if ($start === null) return null;
        [$x, $y] = $this->point($start);
        $rays = [];
        foreach ($this->walk($start, null, $seconds * 1000) as $node => $_) {
            [$lon, $lat] = $this->point($node);
            $dx = ($lon - $x) * 0.724;
            $dy = $lat - $y;
            $angle = (int)floor(atan2($dy, $dx) * 36 / M_PI);
            $radius = hypot($dx, $dy);
            if ($radius > ($rays[$angle][0] ?? 0)) $rays[$angle] = [$radius, [$lon, $lat]];
        }
        if (count($rays) < 3) return null;
        ksort($rays);
        $ring = array_column($rays, 1);
        $ring[] = $ring[0];
        return ['timeLimitS' => $seconds, 'geometry' => ['type' => 'Polygon', 'coordinates' => [$ring]]];
    }
}
