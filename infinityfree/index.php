<?php
declare(strict_types=1);

// ULTRON device portal. Host this file as index.php on an HTTPS PHP host with cURL.
const RELAY = 'https://aryan-device-relay.jarvis-omega-2c17ab.workers.dev';
const FILE_LIMIT = 4194304;
const PART_SIZE = 524288;
const SESSION_IDLE = 1800;
const ACTIONS = ['status', 'message', 'lock', 'sleep', 'restart', 'shutdown', 'screen', 'files.list', 'files.read', 'files.write'];
const UUID = '/\A[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}\z/';

ini_set('display_errors', '0');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: no-referrer');
header('X-Frame-Options: DENY');
if ((empty($_SERVER['HTTPS']) || $_SERVER['HTTPS'] === 'off') && (int) ($_SERVER['SERVER_PORT'] ?? 0) !== 443) {
    http_response_code(403);
    exit('Open the ULTRON portal using HTTPS.');
}
$nonce = base64_encode(random_bytes(18));
header("Content-Security-Policy: default-src 'none'; script-src 'nonce-$nonce'; style-src 'nonce-$nonce'; connect-src 'self'; img-src 'self' blob:; frame-ancestors 'none'; form-action 'self'; base-uri 'none'");
session_name('ULTRONPORTAL');
session_start([
    'use_strict_mode' => 1,
    'cookie_secure' => true,
    'cookie_httponly' => true,
    'cookie_samesite' => 'Strict',
]);
if (isset($_SESSION['seen']) && (time() - $_SESSION['seen'] > SESSION_IDLE || time() - ($_SESSION['signed'] ?? 0) > 28800)) {
    $_SESSION = [];
    session_regenerate_id(true);
}
$_SESSION['csrf'] ??= bin2hex(random_bytes(32));

function reply(array $data, int $status = 200): never
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($data, JSON_INVALID_UTF8_SUBSTITUTE | JSON_THROW_ON_ERROR);
    exit;
}

function param(string $name): string
{
    return is_string($_POST[$name] ?? null) ? $_POST[$name] : '';
}

function uuid(string $value): string
{
    if (!preg_match(UUID, $value)) {
        throw new RuntimeException('Choose a valid device or command.', 400);
    }
    return $value;
}

function sharedPath(string $path, bool $empty = false): string
{
    if ($empty && $path === '') {
        return '';
    }
    if (strlen($path) > 480 || !preg_match('//u', $path)) {
        throw new RuntimeException('Enter a valid path in the shared folder.', 400);
    }
    foreach (explode('/', $path) as $part) {
        if ($part === '' || strlen($part) > 160 || $part[0] === '.' || rtrim($part, '. ') !== $part ||
            preg_match('~[<>:"\\\\|?*\x00-\x1f]~u', $part) ||
            preg_match('/\A(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|\z)/iu', $part)) {
            throw new RuntimeException('Use a relative path in the shared folder.', 400);
        }
    }
    return $path;
}

function relay(string $key, string $path, string $method = 'GET', mixed $payload = null, bool $binary = false): mixed
{
    if (!function_exists('curl_init')) {
        throw new RuntimeException('This hosting account needs PHP cURL.', 503);
    }
    $headers = ['Authorization: Bearer ' . $key];
    if ($payload !== null) {
        $headers[] = $binary ? 'Content-Type: application/octet-stream' : 'Content-Type: application/json';
    }
    $body = '';
    $request = curl_init(RELAY . $path);
    curl_setopt_array($request, [
        CURLOPT_CUSTOMREQUEST => $method,
        CURLOPT_HTTPHEADER => $headers,
        CURLOPT_FOLLOWLOCATION => false,
        CURLOPT_PROTOCOLS => CURLPROTO_HTTPS,
        CURLOPT_SSL_VERIFYPEER => true,
        CURLOPT_SSL_VERIFYHOST => 2,
        CURLOPT_CONNECTTIMEOUT => 5,
        CURLOPT_TIMEOUT => 12,
        CURLOPT_WRITEFUNCTION => static function ($handle, string $part) use (&$body): int {
            if (strlen($body) + strlen($part) > 1048576) {
                return 0;
            }
            $body .= $part;
            return strlen($part);
        },
    ]);
    if ($payload !== null) {
        curl_setopt($request, CURLOPT_POSTFIELDS, $binary ? $payload : json_encode($payload, JSON_THROW_ON_ERROR));
    }
    $ok = curl_exec($request);
    $status = (int) curl_getinfo($request, CURLINFO_RESPONSE_CODE);
    curl_close($request);
    if ($ok === false) {
        throw new RuntimeException('The relay did not respond. Check the command receipt before retrying.', 502);
    }
    if ($status < 200 || $status >= 300) {
        $failure = json_decode($body, true);
        throw new RuntimeException($failure['error'] ?? 'The relay rejected the request.', $status >= 400 && $status < 500 ? $status : 502);
    }
    if ($binary || $status === 204) {
        return $body;
    }
    $json = json_decode($body, true);
    if (!is_array($json)) {
        throw new RuntimeException('The relay returned an invalid response.', 502);
    }
    return $json;
}

function sendCommand(string $key): array
{
    $id = uuid(param('id'));
    $device = uuid(param('device'));
    $action = param('action');
    if (!in_array($action, ACTIONS, true)) {
        throw new RuntimeException('Unknown device action.', 400);
    }
    $args = [];
    if ($action === 'message') {
        $text = trim(param('text'));
        $sender = trim(param('sender'));
        if ($sender !== '' && (!preg_match('/\A[^\x00-\x1f\x7f]{1,40}\z/u', $sender))) {
            throw new RuntimeException('Use up to 40 characters for the sender name.', 400);
        }
        if ($text === '') {
            throw new RuntimeException('Enter a message.', 400);
        }
        $args['text'] = $sender === '' ? $text : $sender . ' — ' . $text;
    } elseif (in_array($action, ['files.list', 'files.read', 'files.write'], true)) {
        $args['path'] = sharedPath(param('path'), $action !== 'files.read');
    }
    if ($action === 'files.write') {
        $file = $_FILES['file'] ?? [];
        if (($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK ||
            !is_string($file['tmp_name'] ?? null) || !is_uploaded_file($file['tmp_name']) ||
            !is_string($file['name'] ?? null) || ($file['size'] ?? PHP_INT_MAX) > FILE_LIMIT) {
            throw new RuntimeException('Choose a file up to 4 MiB. Check the host upload limit if it still fails.', 400);
        }
        $name = sharedPath($file['name']);
        if (str_contains($name, '/')) {
            throw new RuntimeException('Choose a single file.', 400);
        }
        $bytes = file_get_contents($file['tmp_name'], false, null, 0, FILE_LIMIT + 1);
        if ($bytes === false || strlen($bytes) > FILE_LIMIT) {
            throw new RuntimeException('The uploaded file is unavailable or too large.', 400);
        }
        $chunks = $bytes === '' ? [] : str_split($bytes, PART_SIZE);
        foreach ($chunks as $index => $chunk) {
            relay($key, "/v1/attachments/$id/$index", 'PUT', $chunk, true);
        }
        $args['file'] = ['name' => $name, 'size' => strlen($bytes), 'chunks' => count($chunks), 'sha256' => hash('sha256', $bytes)];
    }
    return relay($key, "/v1/devices/$device/commands", 'POST', [
        'id' => $id,
        'action' => $action,
        'args' => (object) $args,
    ]);
}

function downloadAttachment(string $key): never
{
    $id = uuid(param('id'));
    $receipt = relay($key, "/v1/commands/$id");
    if (($receipt['status'] ?? null) !== 'SUCCEEDED' || !in_array($receipt['action'] ?? null, ['files.read', 'screen'], true)) {
        throw new RuntimeException('This command has no completed attachment.', 404);
    }
    $meta = $receipt['result'] ?? [];
    $size = $meta['size'] ?? -1;
    $count = $meta['chunks'] ?? -1;
    if (!is_int($size) || $size < 0 || $size > FILE_LIMIT || $count !== (int) ceil($size / PART_SIZE) ||
        !preg_match('/\A[a-f0-9]{64}\z/', $meta['sha256'] ?? '')) {
        throw new RuntimeException('The attachment metadata is invalid.', 502);
    }
    $bytes = '';
    for ($part = 0; $part < $count; $part++) {
        $chunk = relay($key, "/v1/attachments/$id/$part", 'GET', null, true);
        if (strlen($chunk) !== min(PART_SIZE, $size - $part * PART_SIZE)) {
            throw new RuntimeException('The attachment is incomplete.', 502);
        }
        $bytes .= $chunk;
    }
    if (!hash_equals($meta['sha256'], hash('sha256', $bytes))) {
        throw new RuntimeException('The attachment checksum did not match.', 502);
    }
    header('Content-Type: application/octet-stream');
    header('Content-Disposition: attachment');
    header('Content-Length: ' . strlen($bytes));
    echo $bytes;
    exit;
}

$operation = $_GET['op'] ?? null;
if ($operation !== null) {
    try {
        if ($_SERVER['REQUEST_METHOD'] !== 'POST' || !is_string($operation)) {
            reply(['error' => 'Use the portal to make this request.'], 405);
        }
        if (!hash_equals($_SESSION['csrf'], $_SERVER['HTTP_X_ULTRON_CSRF'] ?? '')) {
            reply(['error' => 'Reload the portal and try again.'], 403);
        }
        if ($operation === 'sign-in') {
            $key = trim(param('key'));
            if (!preg_match('/\A[A-Za-z0-9_-]{43}\z/', $key)) {
                throw new RuntimeException('Enter your 43-character owner access key.', 400);
            }
            relay($key, '/v1/owner');
            session_regenerate_id(true);
            $_SESSION['owner'] = $key;
            $_SESSION['signed'] = $_SESSION['seen'] = time();
            reply(['ok' => true]);
        }
        if ($operation === 'sign-out') {
            $_SESSION = [];
            session_regenerate_id(true);
            reply(['ok' => true]);
        }
        $key = $_SESSION['owner'] ?? '';
        if ($key === '') {
            reply(['error' => 'Connect your owner key to continue.'], 401);
        }
        $_SESSION['seen'] = time();
        session_write_close();
        switch ($operation) {
            case 'devices':
                reply(relay($key, '/v1/devices'));
            case 'command':
                reply(sendCommand($key));
            case 'receipt':
                reply(relay($key, '/v1/commands/' . uuid(param('id'))));
            case 'attachment':
                downloadAttachment($key);
            case 'revoke':
                relay($key, '/v1/devices/' . uuid(param('device')), 'DELETE');
                reply(['ok' => true]);
            default:
                reply(['error' => 'Unknown portal operation.'], 404);
        }
    } catch (Throwable $error) {
        $status = $error->getCode();
        if (!($error instanceof RuntimeException) || $status < 400 || $status > 599) {
            reply(['error' => 'The portal could not finish the request.'], 500);
        }
        reply(['error' => $error->getMessage()], $status);
    }
}
$connected = isset($_SESSION['owner']);
$csrf = $_SESSION['csrf'];
session_write_close();
?>
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="csrf-token" content="<?= htmlspecialchars($csrf, ENT_QUOTES, 'UTF-8') ?>">
<title>ULTRON Device Control</title>
<style nonce="<?= $nonce ?>">
[hidden] { display: none !important; }
:root { color-scheme: dark; font-family: "Segoe UI", system-ui, sans-serif; color: #e8edf2; background: #0b0e13; --edge: #28313b; --muted: #a4aeb9; --red: #ff6756; --teal: #66e2d3; }
* { box-sizing: border-box; }
body { margin: 0; }
.bar { height: 64px; display: flex; gap: 20px; align-items: center; padding: 0 max(20px, calc((100vw - 1130px) / 2)); border-bottom: 1px solid var(--edge); background: #0d1118; }
.brand { color: #f6f6f6; font-size: 20px; font-weight: 780; letter-spacing: .18em; text-decoration: none; }
.bar-label { color: var(--muted); font-size: 13px; }
#sign-out { margin-left: auto; }
main { max-width: 1170px; margin: auto; padding: 22px 20px 64px; }
h1, h2, h3, p { margin: 0; }
h1 { font-size: clamp(25px, 4vw, 34px); letter-spacing: -.03em; }
h2 { font-size: 21px; }
h3 { font-size: 15px; }
#count, .notice { margin-top: 8px; color: var(--muted); }
.portrait { height: 225px; display: grid; place-items: center; perspective: 550px; isolation: isolate; position: relative; margin-bottom: 20px; overflow: hidden; }
.portrait::before { content: ""; position: absolute; width: min(570px, 100%); height: 240px; background: radial-gradient(ellipse, #692b2a6e, #24233634 47%, transparent 72%); z-index: -1; }
.face-tracks { position: absolute; width: 240px; height: 110px; border: 1px solid #653635; border-radius: 50%; transform: rotateX(44deg) rotate(-17deg); box-shadow: 0 0 24px #bc382622, inset 0 0 24px #bc382622; }
.antenna { position: absolute; width: 202px; height: 202px; border: 1px solid #35343a; border-radius: 50%; transform: rotateX(5deg) rotate(15deg); }
.head { position: relative; width: 132px; height: 163px; filter: drop-shadow(0 15px 19px #000b); transition: transform .19s ease-out; }
.head span { position: absolute; }
.shell { inset: 6% 0 1%; clip-path: polygon(14% 9%, 34% 0, 66% 0, 86% 9%, 100% 37%, 89% 76%, 67% 97%, 33% 97%, 11% 76%, 0 37%); background: conic-gradient(from 16deg at 49% 47%, #a3abb4, #35414d, #10131a, #767f89, #2b3442, #d5dde0, #556170, #a3abb4); }
.crown { inset: 1% 14% 44%; clip-path: polygon(20% 2%, 80% 2%, 100% 30%, 88% 75%, 56% 89%, 50% 99%, 44% 89%, 12% 75%, 0 30%); border-top: 1px solid #d4d9e2; background: linear-gradient(125deg, #a0aab3 2%, #536171 31%, #222a37 60%, #737987 71%, #9ea8b4); }
.temple { top: 32%; width: 33%; height: 47%; background: linear-gradient(125deg, #10161f, #697785 34%, #aab4bc 38%, #393e4a 42%, #171b24 76%); clip-path: polygon(4% 6%, 55% 0, 99% 22%, 63% 98%, 0 65%); }
.temple.left { left: 0; }.temple.right { right: 0; transform: scaleX(-1); }
.nose { top: 37%; left: 38%; width: 24%; height: 31%; clip-path: polygon(44% 0, 54% 0, 95% 83%, 60% 98%, 42% 98%, 4% 83%); background: linear-gradient(95deg, #5f6f7e, #909eab 48%, #27323f 51%, #404955); }
.eyes { top: 39%; width: 33%; height: 11%; left: 10%; rotate: 14deg; display: grid; align-items: center; background: #150e13; clip-path: polygon(0 8%, 100% 29%, 86% 78%, 19% 91%); }
.eyes.right { left: auto; right: 10%; transform: scaleX(-1); rotate: -14deg; }
.eyes::after { content: ""; height: 4px; width: 89%; margin-left: 7%; background: #ffd4ba; box-shadow: 0 0 4px 2px #ff5b44, 0 0 8px 4px #e73323; }
.jaw { inset: 60% 17% 2%; clip-path: polygon(3% 4%, 23% 19%, 77% 19%, 97% 4%, 91% 51%, 70% 96%, 30% 96%, 9% 51%); background: linear-gradient(110deg, #2a3645, #7e8a98, #343e4c 54%, #9da6b0 55%, #273442); }
.vents { inset: 69% 32% 15%; border: 2px solid #313845; clip-path: polygon(0 10%, 100% 10%, 81% 88%, 19% 88%); background: repeating-linear-gradient(90deg, #070b10 0px, #0a0d17 4px, #78828d 5px, #596174 8px); }
.heading { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 14px; margin-bottom: 18px; }
.panel { padding: 24px; background: #111720; border: 1px solid var(--edge); border-radius: 16px; }
#login { width: min(480px, 100%); margin: auto; }
#login form { display: grid; gap: 16px; margin-top: 18px; }
.fleet { display: grid; grid-template-columns: repeat(auto-fill, minmax(130px, 1fr)); gap: 10px; margin-bottom: 18px; }
button, input, textarea { font: inherit; }
button { padding: 9px 13px; color: #f2f4f6; background: #843a34; border: 1px solid #b45043; border-radius: 8px; cursor: pointer; }
button:is(:hover, :focus-visible) { background: #a1463a; }
button:disabled { opacity: .53; cursor: default; }
.quiet { background: #161f29; border-color: #384453; }
.quiet:is(:hover, :focus-visible) { background: #223142; }
.device { background: #111821; border-color: var(--edge); text-align: left; display: grid; gap: 7px; min-width: 0; padding: 13px; }
.device:is(:hover, :focus-visible, [aria-pressed="true"]) { background: #1f2029; border-color: #9f554f; }
.device strong { font-size: 14px; line-height: 1.22; overflow-wrap: anywhere; }
.device small { color: var(--muted); }
.dome { --pulse: var(--red); display: inline-block; height: 25px; width: 46px; position: relative; border-radius: 28px 28px 6px 6px; border: 1px solid #46525d; margin-bottom: 3px; background: radial-gradient(ellipse at 47% 2%, #7c8795, #384153 49%, #1a2230 84%); }
.device.online .dome { border-color: #62a89e; background: radial-gradient(ellipse at 42% 9%, #d7ffed, #398c86 35%, #173c3f 78%); box-shadow: 0 2px 10px #579d7d40; }
.device.rx .dome { --pulse: var(--teal); }
.device:is(.tx,.rx) .dome::after { content: ""; position: absolute; inset: -1px; border: 2px solid var(--pulse); border-radius: inherit; animation: outgoing 900ms ease-out both; pointer-events: none; }
.device.rx .dome::after { animation-name: incoming; }
@keyframes outgoing { from { opacity: 1; transform: scale(1); } to { opacity: 0; transform: scale(1.36); } }
@keyframes incoming { from { opacity: .22; transform: scale(1.36); } 60% { opacity: 1; } to { opacity: 0; transform: scale(.93); } }
@media (prefers-reduced-motion: reduce) { .head { transition: none; transform: none !important; } .device:is(.tx,.rx) .dome::after { animation: none; } }
.actions { display: flex; gap: 8px; flex-wrap: wrap; margin: 16px 0; }
.message { display: grid; grid-template-columns: minmax(140px, 200px) minmax(230px, 1fr) auto; align-items: end; gap: 12px; }
label { display: grid; gap: 7px; color: #d5dfeb; font-size: 13px; }
input, textarea, pre { width: 100%; min-width: 0; color: #f3f5f7; background: #090e15; border: 1px solid #344250; border-radius: 8px; padding: 8px 10px; }
textarea { resize: vertical; }
button:focus-visible, input:focus-visible, textarea:focus-visible { outline: 2px solid var(--teal); outline-offset: 2px; }
#shares { border-top: 1px solid var(--edge); margin-top: 20px; padding-top: 16px; }
#files { list-style: none; margin: 0 0 12px; padding: 0; display: grid; gap: 6px; }
#files li { display: flex; align-items: center; justify-content: space-between; gap: 10px; overflow-wrap: anywhere; }
#upload { display: flex; gap: 10px; align-items: end; flex-wrap: wrap; }
#result { white-space: pre-wrap; overflow-wrap: anywhere; }
#receipt { margin-top: 14px; min-height: 1.4em; color: var(--muted); }
.notice { min-height: 1.4em; }
@media (max-width: 630px) { .bar { padding: 0 16px; gap: 11px; } main { padding-inline: 14px; } .portrait { height: 168px; } .head { scale: .75; } .message { grid-template-columns: 1fr; } .panel { padding: 17px; } .heading { margin-bottom: 13px; } }
 
.prompt { margin-top: 18px; color: var(--muted); }
.prompt summary { width: fit-content; cursor: pointer; }
#device-command { margin-top: 12px; display: flex; align-items: end; gap: 9px; }
#device-command label { flex: 1; }
</style>
</head>
<body>
<header class="bar">
  <a class="brand" href="./">ULTRON</a>
  <span class="bar-label">Device control</span>
  <button type="button" id="sign-out" class="quiet" <?= $connected ? '' : 'hidden' ?>>Sign out</button>
</header>
<main>
  <aside class="portrait" aria-hidden="true">
    <div class="antenna"></div>
    <div class="face-tracks"></div>
    <div class="head">
      <span class="shell"></span><span class="crown"></span>
      <span class="temple left"></span><span class="temple right"></span>
      <span class="eyes"></span><span class="eyes right"></span>
      <span class="nose"></span><span class="jaw"></span><span class="vents"></span>
    </div>
  </aside>
  <section id="login" class="panel" <?= $connected ? 'hidden' : '' ?>>
    <h1>Connect your fleet</h1>
    <form id="sign-in">
      <label>Owner access key <input type="password" maxlength="43" name="key" required autocomplete="off"></label>
      <button type="submit">Connect</button>
    </form>
  </section>
  <section id="panel" <?= $connected ? '' : 'hidden' ?>>
    <div class="heading"><div><h1>Connected machines</h1><p id="count">Checking device status</p></div>
      <button type="button" id="refresh" class="quiet">Refresh</button></div>
    <div id="fleet" class="fleet" role="group" aria-label="Paired computers"></div>
    <section class="panel" id="control" hidden>
      <h2 id="selected"></h2>
      <div class="actions" id="actions"></div>
      <form id="message" class="message">
        <label>Sender name <input name="sender" maxlength="40" value="ULTRON" required></label>
        <label>Message <textarea name="text" maxlength="1950" required rows="2"></textarea></label>
        <button type="submit">Send message</button>
      </form>
      <details class="prompt">
        <summary>Device command</summary>
        <form id="device-command">
          <label>Command <input name="command" placeholder="status, lock, browse, or message &lt;text&gt;" maxlength="1970" required autocomplete="off"></label>
          <button type="submit" class="quiet">Run</button>
        </form>
      </details>
      <section id="shares" hidden>
        <div class="heading"><h3 id="folder">Shared folders</h3><button type="button" id="parent" class="quiet">Up one folder</button></div>
        <ul id="files"></ul>
        <form id="upload" hidden><label>Upload to this folder <input type="file" name="file" required></label>
          <button type="submit">Upload</button></form>
      </section>
      <p id="receipt" aria-live="polite"></p>
      <pre id="result" hidden></pre>
    </section>
  </section>
  <p id="notice" class="notice" role="status"></p>
</main>
<script nonce="<?= $nonce ?>">
'use strict';

const $ = id => document.getElementById(id);
const actionList = [
    ['status', 'System status'], ['lock', 'Lock'], ['screen', 'Save screenshot'],
    ['files.list', 'Browse shared folders'], ['sleep', 'Sleep'], ['restart', 'Restart'],
    ['shutdown', 'Shut down'], ['revoke', 'Revoke pairing']
];
const terminal = new Set(['SUCCEEDED', 'FAILED', 'TIMED_OUT', 'OFFLINE']);
const states = { SENT: 'Command sent', RUNNING: 'Device acknowledged', SUCCEEDED: 'Completed', FAILED: 'Failed', TIMED_OUT: 'Timed out', OFFLINE: 'Device offline' };
const state = { devices: [], selected: '', shares: null, busy: false, refreshing: false };
const domes = new Map();
const animations = new Map();
const csrf = document.querySelector('meta[name="csrf-token"]').content;

async function api(operation, input = {}, binary = false) {
    const body = input instanceof FormData ? input : new FormData();
    if (!(input instanceof FormData)) for (const [name, value] of Object.entries(input)) body.set(name, value);
    const url = new URL(location.href);
    url.search = new URLSearchParams({op: operation}).toString();
    const response = await fetch(url, { method: 'POST', headers: { 'X-Ultron-Csrf': csrf }, credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(50_000), body });
    if (binary && response.ok) return response.blob();
    const value = await response.json().catch(() => null);
    if (!response.ok || !value) {
        const error = new Error(value?.error || 'The portal could not reach the relay.');
        error.status = response.status;
        throw error;
    }
    return value;
}

function device() {
    return state.devices.find(item => item.id === state.selected);
}

function node(tag, text, className) {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (className) element.className = className;
    return element;
}

function button(label, click) {
    const element = node('button', label, 'quiet');
    element.type = 'button';
    element.addEventListener('click', click);
    return element;
}

function pulse(deviceId, phase) {
    const dome = domes.get(deviceId);
    if (!dome) return;
    clearTimeout(animations.get(deviceId));
    dome.classList.remove('rx', 'tx');
    void dome.offsetWidth;
    dome.classList.add(phase);
    animations.set(deviceId, setTimeout(() => {
        dome.classList.remove(phase);
        animations.delete(deviceId);
    }, 950));
}

function select(id) {
    state.selected = id;
    state.shares = null;
    $('receipt').textContent = '';
    $('result').hidden = true;
    render();
}

function updateButtons() {
    const selected = device();
    for (const el of $('control').querySelectorAll('button, textarea, input')) el.disabled = state.busy || state.refreshing || !selected?.online;
    const revoke = $('actions').querySelector('[data-revoke]');
    if (revoke) revoke.disabled = state.busy || state.refreshing;
    for (const el of domes.values()) el.disabled = state.busy || state.refreshing;
    $('refresh').disabled = $('sign-out').disabled = state.busy || state.refreshing;
}

function render() {
    const selected = device();
    $('count').textContent = state.devices.filter(item => item.online).length + ' online · ' +
        state.devices.length + ' listed' + (state.devices.length === 30 ? ' · Latest 30 shown' : '');
    $('fleet').replaceChildren();
    domes.clear();
    for (const item of state.devices) {
        const card = button('', () => select(item.id));
        card.className = 'device' + (item.online ? ' online' : '');
        card.setAttribute('aria-pressed', String(item.id === state.selected));
        card.append(node('span', '', 'dome'), node('strong', item.name), node('small', item.online ? 'Online' : 'Offline'));
        $('fleet').append(card);
        domes.set(item.id, card);
    }
    $('control').hidden = !selected;
    if (selected) $('selected').textContent = selected.name;
    renderShares();
    updateButtons();
}

function renderShares() {
    const files = state.shares;
    $('shares').hidden = !files;
    $('files').replaceChildren();
    if (!files) return;
    $('folder').textContent = files.path || 'Shared folders';
    $('parent').hidden = !files.path;
    $('upload').hidden = !files.path;
    for (const entry of files.entries) {
        const relative = files.path ? files.path + '/' + entry.name : entry.name;
        const item = node('li');
        item.append(node('span', entry.name), button(entry.directory ? 'Open' : 'Download',
            () => void run(entry.directory ? 'files.list' : 'files.read', { path: relative })));
        $('files').append(item);
    }
    if (!files.entries.length) $('files').append(node('li', 'This folder is empty.'));
}

async function refresh() {
    if (state.refreshing) return;
    state.refreshing = true;
    updateButtons();
    $('notice').textContent = '';
    try {
        const result = await api('devices');
        if (!Array.isArray(result.devices)) throw new Error('The relay returned an invalid device list.');
        state.devices = result.devices;
        if (!device()) select(state.devices.find(item => item.online)?.id || state.devices[0]?.id || '');
        else render();
        if (!state.devices.length) $('notice').textContent = 'No PCs have paired with this relay.';
    } catch (error) {
        $('notice').textContent = error.message;
        if (error.status === 401) location.reload();
    } finally {
        state.refreshing = false;
        updateButtons();
    }
}

async function receipt(id) {
    return api('receipt', {id});
}

async function finish(command, id) {
    const start = Date.now();
    let previous = '';
    while (true) {
        if (command.status !== previous) {
            $('receipt').textContent = states[command.status] || command.status;
            if (command.status === 'RUNNING' || terminal.has(command.status)) pulse(id, 'rx');
            previous = command.status;
        }
        if (terminal.has(command.status)) return command;
        if (Date.now() - start > 50_000) throw new Error('The receipt is still pending. Command ID ' + command.id);
        await new Promise(resolve => setTimeout(resolve, 1400));
        command = await receipt(command.id);
    }
}

async function download(command) {
    const blob = await api('attachment', { id: command.id }, true);
    const url = URL.createObjectURL(blob);
    const anchor = node('a');
    anchor.href = url;
    anchor.download = command.result?.name || 'ultron-attachment.bin';
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

async function run(action, args = {}, form = new FormData()) {
    const selected = device();
    if (state.busy || state.refreshing || !selected?.online) return;
    if (['lock', 'sleep', 'restart', 'shutdown'].includes(action) &&
        !window.confirm('Send ' + action + ' to ' + selected.name + '?')) return;
    state.busy = true;
    $('result').hidden = true;
    $('receipt').textContent = 'Sending to ' + selected.name;
    updateButtons();
    pulse(selected.id, 'tx');
    const id = crypto.randomUUID();
    for (const [name, value] of Object.entries({ ...args, action, device: selected.id, id })) form.set(name, value);
    try {
        let initial;
        try {
            initial = await api('command', form);
        } catch (error) {
            if (error.status && error.status < 500) throw error;
            initial = await receipt(id).catch(() => {
                throw new Error('Delivery is unconfirmed. Check the PC or refresh before repeating. Command ID ' + id);
            });
        }
        const command = await finish(initial, selected.id);
        if (command.status !== 'SUCCEEDED') throw new Error(command.error || states[command.status]);
        if (action === 'files.list') {
            state.shares = {
                path: command.result?.path || args.path || '',
                entries: Array.isArray(command.result?.entries) ? command.result.entries : []
            };
            renderShares();
        } else if (action === 'files.read' || action === 'screen') {
            await download(command);
        } else if (action === 'status') {
            $('result').textContent = JSON.stringify(command.result, null, 2);
            $('result').hidden = false;
        } else if (action === 'message') {
            $('message').elements.text.value = '';
        } else if (action === 'files.write') {
            $('upload').reset();
            $('receipt').textContent = 'Upload complete. Browse the folder to refresh.';
        }
    } catch (error) {
        $('receipt').textContent = error.message;
    } finally {
        state.busy = false;
        updateButtons();
    }
}

async function revoke() {
    const selected = device();
    if (state.busy || state.refreshing || !selected ||
        !window.confirm('Revoke pairing for ' + selected.name + '? The installed software stays on the PC. Reconnecting requires pairing again.')) return;
    state.busy = true;
    updateButtons();
    try {
        await api('revoke', { device: selected.id });
        state.selected = '';
        await refresh();
    } catch (error) {
        $('receipt').textContent = error.message;
    } finally {
        state.busy = false;
        updateButtons();
    }
}

for (const [action, label] of actionList) {
    const el = button(label, action === 'revoke' ? () => void revoke() : () => void run(action, { path: '' }));
    if (action === 'revoke') el.dataset.revoke = 'true';
    $('actions').append(el);
}
$('message').addEventListener('submit', event => {
    event.preventDefault();
    void run('message', {}, new FormData(event.currentTarget));
});
$('device-command').addEventListener('submit', event => {
    event.preventDefault();
    const input = event.currentTarget.elements.command;
    const match = input.value.trim().match(/^(status|lock|browse|message)(?:\s+([\s\S]+))?$/i);
    if (!match) {
        $('receipt').textContent = 'Use status, lock, browse, or message followed by text.';
        return;
    }
    const command = match[1].toLowerCase();
    const argument = match[2]?.trim();
    if ((command === 'message') !== Boolean(argument)) {
        $('receipt').textContent = command === 'message' ? 'Type a message after the command.' : 'Run this command without extra text.';
        return;
    }
    input.value = '';
    if (command === 'message') {
        void run('message', { sender: $('message').elements.sender.value, text: argument });
    } else if (command === 'browse') {
        void run('files.list', { path: '' });
    } else {
        void run(command);
    }
});
$('upload').addEventListener('submit', event => {
    event.preventDefault();
    void run('files.write', { path: state.shares?.path || '' }, new FormData(event.currentTarget));
});
$('parent').addEventListener('click', () => {
    const current = state.shares?.path || '';
    void run('files.list', { path: current.split('/').slice(0, -1).join('/') });
});
$('sign-in').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const submit = form.querySelector('button');
    submit.disabled = true;
    try {
        await api('sign-in', new FormData(form));
        form.reset();
        location.reload();
    } catch (error) {
        $('notice').textContent = error.message;
    } finally {
        submit.disabled = false;
    }
});
$('sign-out').addEventListener('click', async () => {
    try {
        await api('sign-out');
        location.reload();
    } catch (error) {
        $('notice').textContent = error.message;
    }
});
$('refresh').addEventListener('click', () => void refresh());
const portrait = document.querySelector('.portrait');
const head = portrait.querySelector('.head');
portrait.addEventListener('pointermove', event => {
    const rect = portrait.getBoundingClientRect();
    const rotateX = ((rect.top + rect.height / 2 - event.clientY) / rect.height * 16).toFixed(1);
    const rotateY = ((event.clientX - rect.left - rect.width / 2) / rect.width * 22).toFixed(1);
    head.style.transform = 'rotateX(' + rotateX + 'deg) rotateY(' + rotateY + 'deg)';
});
portrait.addEventListener('pointerleave', () => { head.style.transform = ''; });
if (!$('panel').hidden) void refresh();
</script>
</body>
</html>
