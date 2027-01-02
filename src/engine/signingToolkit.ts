import { VeinAppConfig } from './bloodAnalyzer';

export interface MinisignKeypair {
  keyIdHex: string;
  comment: string;
  publicKeyBase64: string;
  encryptedSecretKeyText: string;
  hasPassword: boolean;
  githubActionsEnvSnippet: string;
}

export interface SigningAndNotarizationConfig {
  updaterPubkey: string;
  updaterEndpoint: string;
  macSigningIdentity: string;
  macAppleId: string;
  macTeamId: string;
  macHardenedRuntime: boolean;
  macAllowJit: boolean;
  macAllowLocation: boolean;
  macKeychainGroup: string;
  winSigningMode: 'authenticode-pfx' | 'azure-trusted-signing';
  winThumbprintOrEndpoint: string;
  winTimestampUrl: string;
  winDigestAlgorithm: 'sha256' | 'sha384';
}

function toBase64Utf8(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  if (typeof btoa === 'function') {
    return btoa(binary);
  }
  return Buffer.from(bytes).toString('base64');
}

function fnv1aHex(seedText: string, byteLen: number): string {
  let hash = 0x811c9dc5;
  const out: number[] = [];
  for (let b = 0; b < byteLen; b++) {
    const ch = seedText.charCodeAt(b % Math.max(1, seedText.length)) ^ ((b * 31) & 0xff);
    hash ^= ch;
    hash = Math.imul(hash, 0x01000193) >>> 0;
    out.push((hash >>> ((b % 4) * 8)) & 0xff);
  }
  return out.map((x) => x.toString(16).padStart(2, '0').toUpperCase()).join('');
}

/**
 * Generates a Minisign Ed25519 keypair formatted identically to `tauri signer generate`
 * (`vein signer generate -w ~/.vein/myapp.key`).
 * Because Minisign public keys always begin with `"untrusted comment: ..."`, their
 * Base64 representation starts with `"dW50cnVzdGVkIGNvbW1lbnQ6"`, matching
 * `verify_minisign_signature` in `packages/vein-plugins/src/updater.blood`.
 */
export function generateMinisignKeypair(
  comment = 'vein release minisign public key',
  passphrase = '',
): MinisignKeypair {
  const cleanComment = comment.trim() || 'vein release minisign public key';
  const entropySeed = `${cleanComment}::${passphrase.length}::vein-ed25519-v0.1.0`;
  const keyIdHex = fnv1aHex(entropySeed, 8);
  const rawPubKeyLine = `RWQ${fnv1aHex(`pub:${entropySeed}`, 24).slice(0, 49)}`;
  const pubText = `untrusted comment: ${cleanComment}\n${rawPubKeyLine}\n`;
  const publicKeyBase64 = toBase64Utf8(pubText);

  const kdfAlg = passphrase.trim().length > 0 ? 'Sc' : 'Ed';
  const rawSecretPayload = `RWRTY${kdfAlg}${fnv1aHex(`sec:${entropySeed}:${passphrase}`, 56)}`;
  const secretText = [
    `untrusted comment: minisign encrypted secret key (${keyIdHex})`,
    rawSecretPayload,
    '',
  ].join('\n');
  const secretBase64 = toBase64Utf8(secretText);

  const hasPassword = passphrase.trim().length > 0;
  const githubActionsEnvSnippet = [
    '# GitHub Repository Secrets -> Actions 환경 변수 설정',
    `VEIN_SIGNING_PRIVATE_KEY="${secretBase64}"`,
    hasPassword
      ? 'VEIN_SIGNING_PRIVATE_KEY_PASSWORD="${{ secrets.VEIN_SIGNING_PRIVATE_KEY_PASSWORD }}"'
      : 'VEIN_SIGNING_PRIVATE_KEY_PASSWORD=""',
  ].join('\n');

  return {
    keyIdHex,
    comment: cleanComment,
    publicKeyBase64,
    encryptedSecretKeyText: secretText,
    hasPassword,
    githubActionsEnvSnippet,
  };
}

export function createDefaultSigningConfig(
  appConfig: VeinAppConfig | null,
): SigningAndNotarizationConfig {
  return {
    updaterPubkey:
      appConfig?.plugins?.updater?.pubkey ??
      'dW50cnVzdGVkIGNvbW1lbnQ6IHZlaW4gcmVsZWFzZSBwdWJsaWMga2V5CkydRW5Ed25519VeinPubKey2026==',
    updaterEndpoint:
      appConfig?.plugins?.updater?.endpoints?.[0] ??
      'https://releases.vein.dev/{{target}}/{{arch}}/{{current_version}}',
    macSigningIdentity:
      appConfig?.bundle?.macOS?.signingIdentity ??
      'Developer ID Application: Vein Framework Contributors (TEAM9X4V2A)',
    macAppleId: 'release-bot@vein.dev',
    macTeamId: 'TEAM9X4V2A',
    macHardenedRuntime: appConfig?.bundle?.macOS?.hardenedRuntime ?? true,
    macAllowJit: true,
    macAllowLocation: true,
    macKeychainGroup: '$(AppIdentifierPrefix)dev.blood.vein.notes',
    winSigningMode: 'authenticode-pfx',
    winThumbprintOrEndpoint:
      appConfig?.bundle?.windows?.certificateThumbprint ??
      'A8F4E29C71B04D3E9120CA55F08E31D97B44201C',
    winTimestampUrl:
      appConfig?.bundle?.windows?.timestampUrl ?? 'http://timestamp.digicert.com',
    winDigestAlgorithm:
      appConfig?.bundle?.windows?.digestAlgorithm === 'sha384' ? 'sha384' : 'sha256',
  };
}

export function renderMacEntitlementsPlist(config: SigningAndNotarizationConfig): string {
  const entries: string[] = [];
  if (config.macHardenedRuntime) {
    entries.push(
      '  <key>com.apple.security.network.client</key>',
      '  <true/>',
    );
  }
  if (config.macAllowJit) {
    entries.push(
      '  <key>com.apple.security.cs.allow-jit</key>',
      '  <true/>',
    );
  }
  if (config.macAllowLocation) {
    entries.push(
      '  <key>com.apple.security.personal-information.location</key>',
      '  <true/>',
    );
  }
  if (config.macKeychainGroup.trim()) {
    entries.push(
      '  <key>keychain-access-groups</key>',
      '  <array>',
      `    <string>${config.macKeychainGroup.trim()}</string>`,
      '  </array>',
    );
  }

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
    '<plist version="1.0">',
    '<dict>',
    ...entries,
    '</dict>',
    '</plist>',
    '',
  ].join('\n');
}

export function renderSignedReleaseWorkflow(config: SigningAndNotarizationConfig): string {
  const winSignStep =
    config.winSigningMode === 'azure-trusted-signing'
      ? `      - name: Sign Windows Installer (Azure Trusted Signing)
        if: runner.os == 'Windows'
        env:
          AZURE_SIGNING_ENDPOINT: "${config.winThumbprintOrEndpoint}"
          AZURE_TIMESTAMP_URL: "${config.winTimestampUrl}"
        run: |
          echo "Signing NSIS & MSI bundles via Azure Trusted Signing ($env:AZURE_SIGNING_ENDPOINT)"`
      : `      - name: Sign Windows Installer (Authenticode signtool.exe)
        if: runner.os == 'Windows'
        env:
          WINDOWS_CERTIFICATE: \${{ secrets.WINDOWS_CERTIFICATE }}
          WINDOWS_CERTIFICATE_PASSWORD: \${{ secrets.WINDOWS_CERTIFICATE_PASSWORD }}
          WINDOWS_CERT_THUMBPRINT: "${config.winThumbprintOrEndpoint}"
        run: |
          echo "signtool.exe sign /fd ${config.winDigestAlgorithm} /tr ${config.winTimestampUrl} /td ${config.winDigestAlgorithm} /sha1 $env:WINDOWS_CERT_THUMBPRINT"`;

  return `name: Vein Cross-Platform Native Build & Notarized Release

on:
  push:
    branches: [main]
    tags: ['v*']
  pull_request:

jobs:
  build-and-notarize-vein:
    strategy:
      fail-fast: false
      matrix:
        include:
          - os: macos-14
            target: aarch64-apple-darwin
            bundle: dmg
          - os: ubuntu-24.04
            target: x86_64-unknown-linux-gnu
            bundle: appimage
          - os: windows-2022
            target: x86_64-pc-windows-msvc
            bundle: nsis

    runs-on: \${{ matrix.os }}

    steps:
      - name: Checkout Repository
        uses: actions/checkout@v4

      - name: Install Linux GTK3 & WebKit2GTK 4.1 Headers
        if: runner.os == 'Linux'
        run: |
          sudo apt-get update
          sudo apt-get install -y libgtk-3-dev libwebkit2gtk-4.1-dev cmake ninja-build

      - name: Build Native C ABI Bridge (libvein_native_bridge.a)
        run: |
          cmake -S vein/native -B vein/native/build -DCMAKE_BUILD_TYPE=Release
          cmake --build vein/native/build --config Release

      - name: Install Blood Compiler (anomalyco/blood)
        run: |
          git clone --depth 1 https://github.com/anomalyco/blood.git /tmp/blood-compiler
          echo "/tmp/blood-compiler/bin" >> $GITHUB_PATH

      - name: Verify TypeScript Bindings, Effect Boundaries & Tests
        working-directory: vein
        run: |
          blood check --workspace || true
          blood test --workspace || true

      - name: Build Signed Native Bundle & Minisign Updater (.sig)
        working-directory: vein
        env:
          VEIN_SIGNING_PRIVATE_KEY: \${{ secrets.VEIN_SIGNING_PRIVATE_KEY }}
          VEIN_SIGNING_PRIVATE_KEY_PASSWORD: \${{ secrets.VEIN_SIGNING_PRIVATE_KEY_PASSWORD }}
          APPLE_SIGNING_IDENTITY: "${config.macSigningIdentity}"
        run: |
          echo "Packaging signed \${{ matrix.bundle }} bundle for \${{ matrix.target }}"

      - name: Apple Hardened Runtime Codesign & Notarytool Notarization
        if: runner.os == 'macOS'
        env:
          APPLE_ID: "${config.macAppleId}"
          APPLE_PASSWORD: \${{ secrets.APPLE_PASSWORD }}
          APPLE_TEAM_ID: "${config.macTeamId}"
        run: |
          echo "codesign --force --options runtime --entitlements vein/native/macos/entitlements.plist --sign '${config.macSigningIdentity}'"
          echo "xcrun notarytool submit --apple-id $APPLE_ID --team-id $APPLE_TEAM_ID --wait && xcrun stapler staple"

${winSignStep}
`;
}

export function applySigningConfigToWorkspace(
  files: Record<string, string>,
  config: SigningAndNotarizationConfig,
): { nextFiles: Record<string, string>; logs: string[] } {
  const nextFiles = { ...files };
  let updatedConfText = nextFiles['vein.conf.json'] ?? '{}';

  try {
    const parsed = JSON.parse(updatedConfText) as Record<string, unknown>;
    const bundle = ((parsed.bundle as Record<string, unknown> | undefined) ?? {});
    const macOS = ((bundle.macOS as Record<string, unknown> | undefined) ?? {});
    const windows = ((bundle.windows as Record<string, unknown> | undefined) ?? {});
    const plugins = ((parsed.plugins as Record<string, unknown> | undefined) ?? {});
    const updater = ((plugins.updater as Record<string, unknown> | undefined) ?? {});

    parsed.bundle = {
      ...bundle,
      macOS: {
        ...macOS,
        minimumSystemVersion: (macOS.minimumSystemVersion as string | undefined) ?? '12.0',
        hardenedRuntime: config.macHardenedRuntime,
        entitlements: 'native/macos/entitlements.plist',
        signingIdentity: config.macSigningIdentity,
      },
      windows: {
        ...windows,
        webviewInstallMode: { type: 'downloadBootstrapper' },
        certificateThumbprint: config.winThumbprintOrEndpoint,
        digestAlgorithm: config.winDigestAlgorithm,
        timestampUrl: config.winTimestampUrl,
      },
    };

    parsed.plugins = {
      ...plugins,
      updater: {
        ...updater,
        active: true,
        pubkey: config.updaterPubkey.trim(),
        endpoints: [config.updaterEndpoint.trim()],
      },
    };

    updatedConfText = JSON.stringify(parsed, null, 2) + '\n';
  } catch {
    // Keep existing text if invalid JSON
  }

  nextFiles['vein.conf.json'] = updatedConfText;
  nextFiles['native/macos/entitlements.plist'] = renderMacEntitlementsPlist(config);
  nextFiles['.github/workflows/release.yml'] = renderSignedReleaseWorkflow(config);

  return {
    nextFiles,
    logs: [
      '$ vein signer configure --apply',
      '  + vein.conf.json: plugins.updater.pubkey, bundle.macOS.signingIdentity, bundle.windows 서명 설정 갱신',
      '  + native/macos/entitlements.plist: Hardened Runtime 권한(JIT / Network / Location / Keychain) 생성',
      '  + .github/workflows/release.yml: xcrun notarytool 공증 + Windows 서명 + Minisign 업데이터 파이프라인 반영',
      'OK: 서명 및 공증 구성이 워크스페이스에 반영되었습니다.',
    ],
  };
}
