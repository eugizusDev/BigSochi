<?php
declare(strict_types=1);
require_once __DIR__ . '/roads.php';

function respond(array $value, int $code = 200): never
{
    http_response_code($code);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($value, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function catalog(): array
{
    return json_decode(file_get_contents(__DIR__ . '/atlas/search.json'), true, flags: JSON_THROW_ON_ERROR);
}

function searchPlaces(): never
{
    $q = $_GET['q'] ?? '';
    $limit = filter_var($_GET['limit'] ?? 10, FILTER_VALIDATE_INT);
    if (!is_string($q) || strlen($q) > 480 || $limit < 1 || $limit > 30) {
        respond(['error' => 'invalid_request'], 400);
    }
    $normal = static fn(string $text) => str_replace('ё', 'е', mb_strtolower(trim($text), 'UTF-8'));
    $needle = $normal($q);
    if (mb_strlen($needle) < 2) respond(['results' => []]);
    $items = [];
    foreach (catalog() as $item) {
        $name = $normal($item['name']);
        $at = mb_strpos($name, $needle);
        if ($at === false) continue;
        unset($item['tier'], $item['elevationM']);
        $items[] = [$at, mb_strlen($name), $item];
    }
    sort($items);
    respond(['results' => array_column(array_slice($items, 0, $limit), 2)]);
}

function validatePoint(mixed $p): void
{
    foreach (['lng', 'lat'] as $axis) {
        $n = $p[$axis] ?? null;
        if ((!is_int($n) && !is_float($n)) || !is_finite($n) || abs($n) > ($axis === 'lat' ? 90 : 180)) {
            respond(['error' => 'invalid_request'], 400);
        }
    }
}

function nearTrail(array $points, array $route, array $exclude): array
{
    $line = $route['geometry']['coordinates'];
    $stride = max(1, intdiv(count($line), 300));
    $choices = [];
    foreach (catalog() as $item) {
        if ($item['tier'] !== 'gem' || in_array($item['id'], $exclude, true)) continue;
        $metric = static fn($x, $y) => hypot(($item['lng'] - $x) * 80500, ($item['lat'] - $y) * 111130);
        foreach ($points as $p) {
            if ($metric($p['lng'], $p['lat']) < 150) continue 2;
        }
        $best = 1500;
        $pos = -1;
        for ($i = 0; $i < count($line); $i += $stride) {
            $d = $metric(...$line[$i]);
            if ($d < $best) {
                $pos = $i;
                $best = $d;
            }
        }
        if ($pos < 0) continue;
        $insert = 1;
        while ($insert < count($points) - 1 && $route['stopIndices'][$insert] < $pos) ++$insert;
        $choices[] = [$best, $insert, $item];
    }
    sort($choices);
    return array_slice($choices, 0, 4);
}

function highlights(RoadNetwork $network, array $points, array $route, array $body): array
{
    $exclude = $body['excludePoiIds'] ?? [];
    $limit = $body['maxDetourS'] ?? 1200;
    if (!is_array($exclude) || count($exclude) > 20 || !is_numeric($limit) || $limit < 0 || $limit > 3600) {
        respond(['error' => 'invalid_request'], 400);
    }
    $suggestions = [];
    foreach (nearTrail($points, $route, $exclude) as [$_, $insert, $item]) {
        $start = $points[$insert - 1];
        $end = $points[$insert];
        $base = $network->route([$start, $end]);
        $extra = $network->route([$start, $item, $end]);
        if (!$base || !$extra) continue;
        $detour = max(0, $extra['durationS'] - $base['durationS']);
        if ($detour > $limit) continue;
        $item['category'] = $item['kind'];
        $item['location'] = ['type' => 'Point', 'coordinates' => [$item['lng'], $item['lat']]];
        $suggestions[] = ['poi' => $item, 'insertIndex' => $insert, 'detourS' => $detour,
            'detourM' => max(0, $extra['distanceM'] - $base['distanceM'])];
    }
    usort($suggestions, static fn($a, $b) => $a['detourS'] <=> $b['detourS']);
    return $suggestions;
}

function handleApi(string $name): never
{
    if ($name === 'health') respond(['status' => 'ok', 'service' => 'bigsochi-shared']);
    if ($name === 'search') searchPlaces();
    if ($name === 'pois' || $name === 'developments') {
        header('Content-Type: application/json; charset=utf-8');
        readfile(__DIR__ . "/atlas/$name.json");
        exit;
    }
    if (!in_array($name, ['routing', 'isochrone', 'highlights'], true)) respond(['error' => 'not_found'], 404);
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') respond(['error' => 'method_not_allowed'], 405);
    $body = json_decode(file_get_contents('php://input', length: 16385), true, 12);
    $mode = $body['mode'] ?? null;
    if (!in_array($mode, ['foot', 'bike', 'car'], true)) respond(['error' => 'invalid_request'], 400);
    if ($name === 'isochrone') {
        $seconds = $body['timeLimitS'] ?? 0;
        if (!is_int($seconds) || $seconds < 300 || $seconds > 5400) respond(['error' => 'invalid_request'], 400);
        validatePoint($body['center'] ?? null);
        $area = (new RoadNetwork($mode))->reach($body['center'], $seconds);
        if (!$area) respond(['error' => 'no_route'], 404);
        respond(['isochrone' => $area]);
    }
    $points = $body[$name === 'routing' ? 'points' : 'waypoints'] ?? null;
    if (!is_array($points) || !array_is_list($points) || count($points) < 2 || count($points) > 10) {
        respond(['error' => 'invalid_request'], 400);
    }
    foreach ($points as $point) validatePoint($point);
    $network = new RoadNetwork($mode);
    $route = $network->route($points);
    if (!$route) respond(['error' => 'no_route'], 404);
    if ($name === 'highlights') respond(['suggestions' => highlights($network, $points, $route, $body)]);
    respond(['route' => $route]);
}
