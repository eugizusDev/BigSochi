<?php
declare(strict_types=1);

ini_set('display_errors', '0');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: strict-origin-when-cross-origin');
header('X-Frame-Options: DENY');
$path = rtrim(explode('?', $_SERVER['REQUEST_URI'], 2)[0], '/');
if (PHP_SAPI === 'cli-server' && $path) {
    if (preg_match('~^/(?:atlas|pages)(/|$)~', $path)) {
        http_response_code(403);
        exit;
    }
    if ($path === '/polet' || is_file(__DIR__ . rawurldecode($path))) return false;
}

if (str_starts_with($path, '/api/')) {
    require_once __DIR__ . '/api.php';
    handleApi(substr($path, 5));
}

// Build a static archive once after a split transfer. Subsequent requests
// (including MapLibre Range requests) go straight to the host's HTTP server.
function prepareArchive(string $target, string $stem, string $checksum): bool
{
    $dest = __DIR__ . $target;
    if (is_file($dest)) return true;
    $atlas = __DIR__ . '/atlas';
    if (!is_file("$atlas/$checksum")) return false;
    // "<sha256> <number of parts>": parts left from a larger build are ignored.
    [$sha, $count] = explode(' ', trim(file_get_contents("$atlas/$checksum"))) + ['', '0'];
    $parts = [];
    $inputs = $sha;
    for ($i = 0; $i < (int) $count; $i++) {
        $part = "$atlas/$stem$i.part";
        if (!is_file($part)) return false;
        $parts[] = $part;
        $inputs .= ' ' . filesize($part) . ':' . filemtime($part);
    }
    // One request joins the parts. The lock file remembers the inputs that did
    // not add up, so visitors do not repeat the work until something changes.
    $lock = $parts ? fopen("$atlas/$checksum.lock", 'c+') : false;
    if (!$lock || !flock($lock, LOCK_EX | LOCK_NB)) return false;
    if (stream_get_contents($lock) === $inputs) return false;
    $name = tempnam($atlas, 'join');
    $out = fopen($name, 'wb');
    foreach ($parts as $part) {
        $in = fopen($part, 'rb');
        stream_copy_to_stream($in, $out);
        fclose($in);
    }
    fclose($out);
    $complete = hash_file('sha256', $name) === $sha;
    if ($complete) {
        if (!is_dir(dirname($dest))) mkdir(dirname($dest), 0755, true);
        chmod($name, 0644);
        $complete = rename($name, $dest);
    } else {
        // A short copy means a full disk, not bad parts: try again next time.
        $whole = filesize($name) === array_sum(array_map('filesize', $parts));
        unlink($name);
        if ($whole) {
            ftruncate($lock, 0);
            rewind($lock);
            fwrite($lock, $inputs);
        }
    }
    fclose($lock);
    return $complete;
}

if (!preg_match('~^/(?:plan|routes|developments|features|(?:places|blog)(?:/[a-z0-9-]+)?)$~D', $path) && $path !== '') {
    http_response_code(404);
    exit('Not found');
}
$page = $path ? str_replace('/', '_', substr($path, 1)) : 'home';
$rsc = ($_SERVER['HTTP_RSC'] ?? '') === '1' || isset($_GET['_rsc']);
$file = __DIR__ . '/pages/' . $page . ($rsc ? '.rsc' : '.html');
if (!is_file($file)) {
    http_response_code(404);
    exit('Not found');
}
if (!prepareArchive('/sochi.pmtiles', 'map', 'map.sha256')) {
    http_response_code(503);
    exit('Map data is being installed');
}
// The site is whole without the heights: only 3D, contours and sections wait.
prepareArchive('/map/relief-v1/dem.pmtiles', 'relief-v1-', 'relief-v1.sha256');
header('Vary: RSC, Accept-Encoding');
header('Cache-Control: no-cache');
header('Content-Type: ' . ($rsc ? 'text/x-component' : 'text/html') . '; charset=utf-8');
$source = file_get_contents($file);
$nonce = base64_encode(random_bytes(24));
if (preg_match('/nonce="([a-f0-9-]{36})"/', $source, $match)) {
    $source = str_replace($match[1], $nonce, $source);
}
if (!$rsc) {
    $raster = 'https://s3.amazonaws.com https://server.arcgisonline.com https://*.tile.opentopomap.org';
    header("Content-Security-Policy: default-src 'self'; script-src 'self' 'nonce-$nonce' 'strict-dynamic'; " .
        "style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: $raster; connect-src 'self' $raster; " .
        "worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'self'; object-src 'none'");
}
echo $source;
