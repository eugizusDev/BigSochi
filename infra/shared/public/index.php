<?php
declare(strict_types=1);

ini_set('display_errors', '0');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: strict-origin-when-cross-origin');
header('X-Frame-Options: DENY');

$siteOrigin = 'https://sochi.domavoice.ru';
$path = rtrim(explode('?', $_SERVER['REQUEST_URI'], 2)[0], '/');

if (PHP_SAPI === 'cli-server' && $path) {
    if (preg_match('~^/(?:atlas|pages)(/|$)~', $path)) {
        http_response_code(403);
        exit;
    }
    if ($path === '/polet' || is_file(__DIR__ . rawurldecode($path))) return false;
}

if ($path === '/rss.xml') {
    header('Location: /feed.xml', true, 308);
    exit;
}

if ($path === '/.well-known/llms.txt' && is_file(__DIR__ . '/llms.txt')) {
    header('Content-Type: text/plain; charset=utf-8');
    header('Cache-Control: public, max-age=3600');
    header('X-Robots-Tag: noindex, follow');
    header('Link: <' . $siteOrigin . '>; rel="canonical"; type="text/html"');
    readfile(__DIR__ . '/llms.txt');
    exit;
}

// Russian category slug aliases -> canonical category slugs.
$categoryAliases = [
    'vodopady' => 'waterfall',
    'peshchery' => 'cave',
    'smotrovye' => 'viewpoint',
    'plyazhi' => 'beach',
    'parki' => 'park',
    'muzei' => 'museum',
    'gastro' => 'restaurant',
];
if (preg_match('~^/places/([a-z0-9-]+?)(\.md)?$~D', $path, $aliasMatch)) {
    $aliasSlug = $aliasMatch[1];
    $mdSuffix = $aliasMatch[2] ?? '';
    if (isset($categoryAliases[$aliasSlug])) {
        header('Location: /places/' . $categoryAliases[$aliasSlug] . $mdSuffix, true, 308);
        exit;
    }
}

if (str_starts_with($path, '/api/')) {
    require_once __DIR__ . '/api.php';
    handleApi(substr($path, 5));
}

// RFC 9110 Accept header check: returns true only when an explicit
// text/markdown or text/x-markdown media range has q > 0 and higher priority
// than text/html (wildcards */* and text/* never trigger Markdown delivery).
function prefersMarkdown(string $accept): bool
{
    if (trim($accept) === '') return false;
    $bestMd = -1.0;
    $bestHtml = -1.0;
    foreach (explode(',', $accept) as $part) {
        $segments = explode(';', $part);
        $type = strtolower(trim($segments[0] ?? ''));
        if ($type === '') continue;
        $q = 1.0;
        for ($i = 1, $n = count($segments); $i < $n; $i++) {
            $param = trim($segments[$i]);
            if (str_starts_with($param, 'q=') || str_starts_with($param, 'Q=')) {
                $val = substr($param, 2);
                if (!is_numeric($val)) {
                    $q = 0.0;
                } else {
                    $num = (float) $val;
                    $q = ($num < 0.0 || $num > 1.0) ? 0.0 : $num;
                }
                break;
            }
        }
        if ($type === 'text/markdown' || $type === 'text/x-markdown') {
            if ($q > $bestMd) $bestMd = $q;
        } elseif ($type === 'text/html' || $type === 'application/xhtml+xml') {
            if ($q > $bestHtml) $bestHtml = $q;
        }
    }
    if ($bestMd <= 0.0) return false;
    if ($bestHtml < 0.0) return true;
    return $bestMd > $bestHtml;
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

$directMarkdown = false;
$canonicalPath = $path === '' ? '/' : $path;

if (str_ends_with($path, '.md')) {
    $directMarkdown = true;
    $stem = substr($path, 0, -3);
    $canonicalPath = ($stem === '/index') ? '/' : $stem;
}

$routeTestPath = $canonicalPath === '/' ? '' : $canonicalPath;
if (
    !preg_match('~^/(?:plan|routes|developments|features|(?:places|blog)(?:/[a-z0-9-]+)?)$~D', $routeTestPath)
    && $routeTestPath !== ''
) {
    http_response_code(404);
    exit('Not found');
}

$page = $routeTestPath ? str_replace('/', '_', substr($routeTestPath, 1)) : 'home';
$markdownPath = $canonicalPath === '/' ? '/index.md' : $canonicalPath . '.md';
$rsc = !$directMarkdown && ((($_SERVER['HTTP_RSC'] ?? '') === '1') || isset($_GET['_rsc']));
$wantMarkdown = $directMarkdown || (!$rsc && prefersMarkdown($_SERVER['HTTP_ACCEPT'] ?? ''));

if ($wantMarkdown) {
    $mdFile = __DIR__ . '/pages/' . $page . '.md';
    if (!is_file($mdFile)) {
        http_response_code(404);
        header('Content-Type: text/markdown; charset=utf-8');
        header('X-Robots-Tag: noindex, nofollow');
        exit("# 404 — Страница не найдена\n");
    }
    header('Vary: Accept, Accept-Encoding');
    header('Cache-Control: public, max-age=3600');
    header('Content-Type: text/markdown; charset=utf-8');
    header('Content-Location: ' . $markdownPath);
    header('X-Robots-Tag: noindex, follow');
    header('Link: <' . $siteOrigin . ($canonicalPath === '/' ? '' : $canonicalPath) . '>; rel="canonical"; type="text/html", </llms.txt>; rel="llms-txt"; type="text/plain"');
    readfile($mdFile);
    exit;
}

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

header('Vary: RSC, Accept, Accept-Encoding');
header('Cache-Control: no-cache');
header('Content-Type: ' . ($rsc ? 'text/x-component' : 'text/html') . '; charset=utf-8');
if (!$rsc) {
    header(
        'Link: <' . $markdownPath . '>; rel="alternate"; type="text/markdown", ' .
        '</llms.txt>; rel="llms-txt"; type="text/plain", ' .
        '</llms-full.txt>; rel="alternate"; type="text/plain"; title="BigSochi Full Corpus", ' .
        '</feed.xml>; rel="alternate"; type="application/rss+xml"; title="BigSochi RSS", ' .
        '</feed.json>; rel="alternate"; type="application/feed+json"; title="BigSochi JSON Feed"'
    );
}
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
