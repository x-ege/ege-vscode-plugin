// SDK identity: updated only by the verified release import procedure.
import * as fs from 'fs-extra';
import * as path from 'path';
import * as crypto from 'crypto';
import * as https from 'https';
import { pipeline } from 'stream';
import { promisify } from 'util';
import decompress = require('decompress');
const pin = require('../sdk-pin.json') as {
    version: string; sdk_commit: string; source_commit: string; zip_sha256: string; zip_url: string;
    ccap_commit: string; installer_commit: string; source_archive_sha256: string; files: Record<string,string>;
    candidate_only: boolean; source_tag?: string; official_run_id?: number;
};
export const SDK_VERSION = pin.version;
export const SDK_COMMIT = pin.sdk_commit;
export const CORE_COMMIT = pin.source_commit;
export const SDK_SHA256 = pin.zip_sha256;
export const SDK_URL = pin.zip_url;
export function sha256(file: string) { return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'); }
export function verifySdk(dir: string) {
    const info = fs.readJsonSync(path.join(dir, 'sdk-build-info.json'));
    if (info.version !== SDK_VERSION || info.sdk_commit !== SDK_COMMIT || info.source_commit !== CORE_COMMIT ||
        info.installer_commit !== pin.installer_commit || info.source_archive_sha256 !== pin.source_archive_sha256 ||
        info.candidate_only !== pin.candidate_only ||
        (!pin.candidate_only && (info.source_tag !== pin.source_tag || info.official_run_id !== pin.official_run_id))) {
        throw new Error('XEGE SDK version or source revision mismatch. Expected ' + SDK_VERSION + ' (' + SDK_COMMIT + ').');
    }
    if (fs.readFileSync(path.join(dir, 'source-commit.txt'), 'utf8').trim() !== CORE_COMMIT) {
        throw new Error('XEGE SDK core provenance mismatch.');
    }
    for (const [file,digest] of Object.entries(pin.files)) {
        if (!fs.existsSync(path.join(dir,file)) || sha256(path.join(dir,file))!==digest) throw new Error('SDK pinned metadata mismatch: '+file);
    }
    const manifest = fs.readJsonSync(path.join(dir, 'artifact-provenance.json'));
    if (manifest.version !== SDK_VERSION || manifest.source_commit !== CORE_COMMIT) throw new Error('XEGE SDK provenance mismatch.');
    const entries = Object.entries(manifest.files as Record<string,string>).filter(([p]) => p.startsWith('include/') || p.startsWith('lib/') || p.startsWith('licenses/') || p.startsWith('source/') || p === 'LICENSE' || p === 'THIRD_PARTY_NOTICES.md' || p === 'component-provenance.json');
    if (!entries.length || !entries.some(([p]) => p === 'include/graphics.h')) throw new Error('XEGE SDK manifest incomplete.');
    for (const [file, digest] of entries) {
        if (file.includes('..') || path.isAbsolute(file) || !/^[a-f0-9]{64}$/.test(digest) ||
            !fs.existsSync(path.join(dir, file)) || sha256(path.join(dir, file)) !== digest) {
            throw new Error('XEGE SDK artifact integrity check failed: ' + file);
        }
    }
    if (!fs.existsSync(path.join(dir, 'cmake', 'EgeSDK.cmake'))) throw new Error('XEGE SDK CMake import module missing.');
}
export function isVerifiedSdk(dir: string) {
    try { verifySdk(dir); return true; } catch (_) { return false; }
}
const streamPipeline = promisify(pipeline);
async function download(url: string, destination: string, redirects = 0): Promise<void> {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password || redirects > 5) throw new Error('Invalid SDK HTTPS download URL/redirect.');
    await new Promise<void>((resolve, reject) => {
        const request = https.get(parsed, response => {
            if ([301,302,303,307,308].includes(response.statusCode || 0)) {
                response.resume();
                if (!response.headers.location) return reject(new Error('SDK redirect missing Location.'));
                download(new URL(response.headers.location, parsed).toString(), destination, redirects + 1).then(resolve,reject);
            } else if (response.statusCode !== 200) {
                response.resume(); reject(new Error('SDK download HTTP ' + response.statusCode + '. Use the bundled candidate until its release is published.'));
            } else {
                streamPipeline(response, fs.createWriteStream(destination, {flags:'wx'})).then(() => resolve(),reject);
            }
        }).on('error', reject);
        request.setTimeout(30000, () => request.destroy(new Error('SDK download timed out.')));
    });
}
export async function installDownloadedSdk(url: string, destination: string) {
    const staging = await fs.mkdtemp(path.join(path.dirname(destination), 'sdk-download-'));
    try {
        const archive = path.join(staging, 'sdk.zip');
        await download(url, archive);
        if (sha256(archive) !== SDK_SHA256) throw new Error('SDK ZIP SHA256 mismatch; download discarded.');
        const extracted = path.join(staging, 'extracted');
        const files = await decompress(archive, extracted);
        if (!files.length) throw new Error('Empty SDK archive.');
        const root = path.join(extracted, 'ege-' + SDK_VERSION);
        verifySdk(root);
        await fs.move(root, destination, {overwrite:true});
    } finally { await fs.remove(staging); }
}
