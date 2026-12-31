/**
 * V1Signer - Implements JAR v1 APK signing
 */
import * as pako from 'pako';
import forge from 'node-forge';
import { getSubtle, arrayBufferToBase64 } from './Crypto.js';
import { parseZipCentralDirectory, getEntryDataOffset, findEndOfCentralDirectory, computeCrc32, createLocalFileHeader, createCentralDirectoryHeader, createEndOfCentralDirectory, concatBytes } from './ZipUtils.js';
export class V1Signer {
    signingKey;
    schemes;
    keyName;
    constructor(options) {
        this.signingKey = options.signingKey;
        this.schemes = options.schemes ?? [2, 3];
        this.keyName = options.keyName ?? 'CERT';
    }
    async sign(apkData) {
        const eocd = findEndOfCentralDirectory(apkData);
        if (!eocd) {
            throw new Error('Invalid APK: EOCD not found');
        }
        const cd = parseZipCentralDirectory(apkData);
        const originalLocal = apkData.subarray(0, cd.offset);
        const originalCd = apkData.subarray(cd.offset, eocd.recordOffset);
        const subtle = await getSubtle();
        const manifestSections = [];
        const sfSections = [];
        for (const entry of cd.entries) {
            if (entry.name.startsWith('META-INF/'))
                continue;
            if (entry.name.endsWith('/'))
                continue;
            const dataOffset = getEntryDataOffset(apkData, entry.localHeaderOffset);
            const compressed = apkData.subarray(dataOffset, dataOffset + entry.compressedSize);
            const content = entry.compressionMethod === 0
                ? compressed
                : new Uint8Array(pako.inflateRaw(compressed));
            const digest = new Uint8Array(await subtle.digest('SHA-256', content));
            const b64 = arrayBufferToBase64(digest);
            const section = makeSection([`Name: ${entry.name}`, `SHA-256-Digest: ${b64}`]);
            manifestSections.push(section);
            const sfDigest = new Uint8Array(await subtle.digest('SHA-256', section));
            sfSections.push(makeSection([`Name: ${entry.name}`, `SHA-256-Digest: ${arrayBufferToBase64(sfDigest)}`]));
        }
        const mainAttrs = makeSection(['Manifest-Version: 1.0']);
        const manifest = concatBytes([mainAttrs, ...manifestSections]);
        const manifestDigest = new Uint8Array(await subtle.digest('SHA-256', manifest));
        const schemesLine = this.schemes.length ? `X-Android-APK-Signed: ${this.schemes.join(', ')}\r\n` : '';
        const sfMain = makeSection([
            'Signature-Version: 1.0',
            'Created-By: 1.0 (Android)',
            `SHA-256-Digest-Manifest: ${arrayBufferToBase64(manifestDigest)}`,
            ...(this.schemes.length ? [`X-Android-APK-Signed: ${this.schemes.join(', ')}`] : []),
        ]);
        const sf = concatBytes([sfMain, ...sfSections]);
        const rsa = this.createRsaBlock(sf);
        const files = [
            { name: `META-INF/MANIFEST.MF`, data: manifest },
            { name: `META-INF/${this.keyName}.SF`, data: sf },
            { name: `META-INF/${this.keyName}.RSA`, data: rsa }
        ];
        const localBuffers = [];
        const cdBuffers = [];
        let newLocalSize = 0;
        for (const file of files) {
            const name = textToBytes(file.name);
            const data = file.data;
            const crc = computeCrc32(data);
            const local = createLocalFileHeader(name, data, crc);
            localBuffers.push(local, data);
            cdBuffers.push(createCentralDirectoryHeader(name, data, crc, cd.offset + newLocalSize));
            newLocalSize += local.length + data.length;
        }
        const newLocal = concatBytes(localBuffers);
        const newCd = concatBytes([originalCd, ...cdBuffers]);
        const centralDirectoryOffset = cd.offset + newLocalSize;
        const centralDirectorySize = newCd.length;
        const newEocd = createEndOfCentralDirectory(cd.entries.length + files.length, centralDirectorySize, centralDirectoryOffset);
        return concatBytes([originalLocal, newLocal, newCd, newEocd]);
    }
    createRsaBlock(sfBytes) {
        const certPem = this.signingKey.getCertificate();
        const keyPem = this.signingKey.getPrivateKey();
        const cert = forge.pki.certificateFromPem(certPem);
        const key = forge.pki.privateKeyFromPem(keyPem);
        const p7 = forge.pkcs7.createSignedData();
        const content = sfBytes.reduce((s, b) => s + String.fromCharCode(b), '');
        p7.content = forge.util.createBuffer(content, 'raw');
        p7.addCertificate(cert);
        p7.addSigner({
            key,
            certificate: cert,
            digestAlgorithm: forge.pki.oids.sha256,
            authenticatedAttributes: []
        });
        p7.sign();
        const der = forge.asn1.toDer(p7.toAsn1());
        const rsa = new Uint8Array(der.length());
        const bytes = der.getBytes();
        for (let i = 0; i < bytes.length; i++) {
            rsa[i] = bytes.charCodeAt(i) & 0xff;
        }
        return rsa;
    }
}
function textToBytes(text) {
    return new TextEncoder().encode(text);
}
// JAR-спецификация: строки манифеста не длиннее 72 байт, продолжение — с пробела.
function wrapLine(line) {
    if (line.length <= 70)
        return line;
    const parts = [];
    let rest = line;
    let limit = 70;
    while (rest.length > limit) {
        parts.push(rest.slice(0, limit));
        rest = ' ' + rest.slice(limit);
        limit = 69;
    }
    parts.push(rest);
    return parts.join('\r\n');
}
function makeSection(lines) {
    return textToBytes(lines.map(wrapLine).join('\r\n') + '\r\n\r\n');
}
//# sourceMappingURL=V1Signer.js.map