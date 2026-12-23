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

// Build the static archive once after a split transfer. Subsequent requests
// (including MapLibre Range requests) go straight to the host's HTTP server.
function prepareTiles(): bool
{
    $dest = __DIR__ . '/sochi.pmtiles';
    if (is_file($dest)) return true;
    $parts = glob(__DIR__ . '/atlas/map*.part');
    if (!$parts) return false;
    $name = tempnam(__DIR__ . '/atlas', 'tiles');
    $out = fopen($name, 'wb');
    foreach ($parts as $part) {
        $in = fopen($part, 'rb');
        stream_copy_to_stream($in, $out);
        fclose($in);
    }
    fclose($out);
    if (hash_file('sha256', $name) !== trim(file_get_contents(__DIR__ . '/atlas/map.sha256'))) {
        unlink($name);
        return false;
    }
    chmod($name, 0644);
    return rename($name, $dest);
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
if (!prepareTiles()) {
    http_response_code(503);
    exit('Map data is being installed');
}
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
