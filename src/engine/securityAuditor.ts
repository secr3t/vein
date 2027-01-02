import { AnalysisReport, analyzeWorkspace, CapabilityConfig, VeinAppConfig } from './bloodAnalyzer';

export type SecurityAuditStatus = 'pass' | 'warn' | 'fail';

export interface SecurityAuditFinding {
  id: string;
  category: 'CSP' | 'Isolation' | 'Capabilities' | 'Sidecar' | 'Network · SQL' | 'Mobile' | 'Blood FFI';
  title: string;
  status: SecurityAuditStatus;
  filePath: string;
  detail: string;
  recommendation: string;
}

export interface SecurityAuditReport {
  findings: SecurityAuditFinding[];
  passCount: number;
  warnCount: number;
  failCount: number;
  allClear: boolean;
}

const DESKTOP_ONLY_PERMISSIONS = [
  'shell:allow-spawn-sidecar',
  'process:allow-restart',
  'global-shortcut:allow-register',
  'autostart:allow-enable',
  'autostart:allow-disable',
  'core:tray:allow-action',
  'core:menu:allow-new',
  'window-state:default',
  'positioner:default',
  'cli:default',
  'localhost:default',
];

export function auditVeinSecurity(
  files: Record<string, string>,
  existingReport?: AnalysisReport,
): SecurityAuditReport {
  const report = existingReport ?? analyzeWorkspace(files);
  const appCfg: VeinAppConfig | null = report.appConfig;
  const cap: CapabilityConfig | null = report.capabilityConfig;
  const mobileCap: CapabilityConfig | null = report.mobileCapabilityConfig;
  const findings: SecurityAuditFinding[] = [];

  // 1. SEC-CSP-01: Content Security Policy
  const csp = appCfg?.app?.security?.csp?.trim() ?? '';
  const hasUnsafeEval = csp.includes("'unsafe-eval'");
  const hasWildcardSrc = /(?:default-src|script-src)\s+[^;]*\*/.test(csp);
  if (!csp || hasUnsafeEval || hasWildcardSrc) {
    findings.push({
      id: 'SEC-CSP-01',
      category: 'CSP',
      title: 'WebView Content-Security-Policy (CSP) 스크립트 실행 경계',
      status: 'fail',
      filePath: 'vein.conf.json',
      detail: !csp
        ? 'app.security.csp가 비어 있어 임의 원격 스크립트 삽입(XSS -> IPC 호출)에 노출되어 있습니다.'
        : `'unsafe-eval' 또는 와일드카드(*) 지시어가 감지되었습니다: ${csp}`,
      recommendation: "default-src 'self' vein://localhost asset://localhost; script-src 'self' 정책을 강제하세요.",
    });
  } else {
    findings.push({
      id: 'SEC-CSP-01',
      category: 'CSP',
      title: 'WebView Content-Security-Policy (CSP) 스크립트 실행 경계',
      status: 'pass',
      filePath: 'vein.conf.json',
      detail: `unsafe-eval 및 와일드카드 스크립트 출처 없음 (${csp})`,
      recommendation: '현재 CSP 정책을 유지하세요.',
    });
  }

  // 2. SEC-ISO-02: IPC Isolation Pattern, Prototype Freezing & Remote Origin Guard
  const patternUse = appCfg?.app?.security?.pattern?.use ?? 'brownfield';
  const freezeProto = appCfg?.app?.security?.freezePrototype === true;
  const remoteUrls = cap?.remote?.urls ?? [];
  const hasWildcardRemote = remoteUrls.some(
    (u) => u === '*' || u === 'http://*' || u === 'https://*' || u.startsWith('http://'),
  );
  if (patternUse === 'isolation' && freezeProto && !hasWildcardRemote) {
    findings.push({
      id: 'SEC-ISO-02',
      category: 'Isolation',
      title: 'Tauri v2 Isolation(AES-GCM) 샌드박스 · Prototype 동결 · Remote Origin 검증',
      status: 'pass',
      filePath: 'vein.conf.json',
      detail: `pattern.use = "isolation" · freezePrototype = true · 안전 원격 출처(${remoteUrls.length}개)`,
      recommendation: '모든 IPC 페이로드가 샌드박스 iframe AES-GCM 서명 및 remote.urls 검증을 거칩니다.',
    });
  } else {
    findings.push({
      id: 'SEC-ISO-02',
      category: 'Isolation',
      title: 'Tauri v2 Isolation(AES-GCM) 샌드박스 · Prototype 동결 · Remote Origin 검증',
      status: (patternUse === 'brownfield' && !freezeProto) || hasWildcardRemote ? 'fail' : 'warn',
      filePath: hasWildcardRemote ? 'capabilities/default.json' : 'vein.conf.json',
      detail: hasWildcardRemote
        ? `capabilities.remote.urls에 평문 http:// 또는 전체 와일드카드(${remoteUrls.join(', ')})가 허용되었습니다.`
        : `현재 pattern.use="${patternUse}", freezePrototype=${String(freezeProto)} 상태입니다.`,
      recommendation:
        '프로토타입 오염 및 원격 IPC 탈취 차단을 위해 isolation 패턴, freezePrototype: true, 명시적 https:// remote.urls만 허용하세요.',
    });
  }

  // 3. SEC-FS-03: Filesystem allow/deny capability scopes
  const fsAllow = cap?.scopes?.fs?.allow ?? [];
  const fsDeny = cap?.scopes?.fs?.deny ?? [];
  const hasRootWildcard = fsAllow.some((r) => r === '*' || r === '**' || r === '/*' || r === '/**');
  const blocksEnvAndEtc = fsDeny.includes('/*/.env*') && fsDeny.includes('/etc/*');
  if (!cap || hasRootWildcard) {
    findings.push({
      id: 'SEC-FS-03',
      category: 'Capabilities',
      title: '파일시스템(scopes.fs) 최소 권한 및 시크릿(.env) 우선 차단',
      status: 'fail',
      filePath: 'capabilities/default.json',
      detail: !cap
        ? 'capabilities/default.json을 파싱할 수 없습니다.'
        : `루트 와일드카드 허용 스코프(${fsAllow.join(', ')})가 감지되었습니다.`,
      recommendation: '루트 와일드카드를 제거하고 앱 전용 디렉터리(/notes/*, /store/* 등)만 허용하세요.',
    });
  } else if (!blocksEnvAndEtc) {
    findings.push({
      id: 'SEC-FS-03',
      category: 'Capabilities',
      title: '파일시스템(scopes.fs) 최소 권한 및 시크릿(.env) 우선 차단',
      status: 'warn',
      filePath: 'capabilities/default.json',
      detail: 'scopes.fs.deny에 /etc/* 또는 /*/.env* 차단 규칙이 누락되었습니다.',
      recommendation: '경로 트래버설 및 환경변수 유출 방지를 위해 /etc/* 및 /*/.env*를 deny 목록에 유지하세요.',
    });
  } else {
    findings.push({
      id: 'SEC-FS-03',
      category: 'Capabilities',
      title: '파일시스템(scopes.fs) 최소 권한 및 시크릿(.env) 우선 차단',
      status: 'pass',
      filePath: 'capabilities/default.json',
      detail: `허용 경로 ${fsAllow.length}개 제한 · /etc/* 및 /*/.env* deny 우선 차단 활성`,
      recommendation: '현재 파일시스템 ACL 스코프가 안전합니다.',
    });
  }

  // 4. SEC-SH-04: Sidecar allowlist <-> bundle.externalBin alignment
  const hasSidecarPerm = Boolean(cap?.permissions.includes('shell:allow-spawn-sidecar'));
  const sidecarAllow = cap?.scopes?.shell?.sidecars ?? [];
  const bundleBins = appCfg?.bundle?.externalBin ?? [];
  const wildcardSidecar = sidecarAllow.some((s) => s.includes('*'));
  const unbundledSidecars = sidecarAllow.filter((s) => !bundleBins.includes(s));

  if (hasSidecarPerm && (sidecarAllow.length === 0 || wildcardSidecar)) {
    findings.push({
      id: 'SEC-SH-04',
      category: 'Sidecar',
      title: '외부 사이드카(scopes.shell.sidecars · bundle.externalBin) 교차 검증',
      status: 'fail',
      filePath: 'capabilities/default.json',
      detail:
        sidecarAllow.length === 0
          ? 'shell:allow-spawn-sidecar 권한이 켜져 있으나 scopes.shell.sidecars 허용 목록이 비어 있습니다.'
          : `사이드카 스코프에 와일드카드(${sidecarAllow.join(', ')})가 포함되어 임의 바이너리 실행 위험이 있습니다.`,
      recommendation: '정확한 번들 상대 경로(예: binaries/vein-worker)만 명시하고 와일드카드를 금지하세요.',
    });
  } else if (hasSidecarPerm && unbundledSidecars.length > 0) {
    findings.push({
      id: 'SEC-SH-04',
      category: 'Sidecar',
      title: '외부 사이드카(scopes.shell.sidecars · bundle.externalBin) 교차 검증',
      status: 'warn',
      filePath: 'vein.conf.json',
      detail: `ACL에 허용된 사이드카(${unbundledSidecars.join(', ')})가 bundle.externalBin에 선언되지 않았습니다.`,
      recommendation: 'vein.conf.json의 bundle.externalBin과 scopes.shell.sidecars 목록을 1:1로 일치시키세요.',
    });
  } else {
    findings.push({
      id: 'SEC-SH-04',
      category: 'Sidecar',
      title: '외부 사이드카(scopes.shell.sidecars · bundle.externalBin) 교차 검증',
      status: 'pass',
      filePath: 'capabilities/default.json',
      detail: hasSidecarPerm
        ? `승인된 사이드카(${sidecarAllow.join(', ')})가 bundle.externalBin과 1:1 일치`
        : 'shell:allow-spawn-sidecar 권한 비활성화 (외부 프로세스 실행 차단)',
      recommendation: '타깃 트리플 접미사 바이너리만 제한적으로 실행됩니다.',
    });
  }

  // 5. SEC-NET-05: HTTP SSRF, WebSocket TLS & SQL connection scoping
  const httpDeny = cap?.scopes?.http?.deny ?? [];
  const hasMetadataDeny = httpDeny.some((u) => u.includes('169.254.169.254'));
  const hasSqlPerm = Boolean(cap?.permissions.some((p) => p.startsWith('sql:')));
  const sqlConns = cap?.scopes?.sql?.connections ?? [];
  const wildcardSql = sqlConns.some((c) => c === '*');
  const hasWsPerm = Boolean(cap?.permissions.some((p) => p.startsWith('websocket:')));
  const wsUrls = cap?.scopes?.websocket?.urls ?? [];
  const insecureRemoteWs = wsUrls.some(
    (u) => u === '*' || (u.startsWith('ws://') && !u.startsWith('ws://localhost') && !u.startsWith('ws://127.0.0.1')),
  );

  if (!hasMetadataDeny || (hasSqlPerm && (sqlConns.length === 0 || wildcardSql)) || (hasWsPerm && insecureRemoteWs)) {
    findings.push({
      id: 'SEC-NET-05',
      category: 'Network · SQL',
      title: 'HTTP 클라우드 메타데이터 SSRF · WebSocket TLS(wss://) · SQL 연결 URI 스코프',
      status: wildcardSql || insecureRemoteWs ? 'fail' : 'warn',
      filePath: 'capabilities/default.json',
      detail: !hasMetadataDeny
        ? 'scopes.http.deny에 클라우드 메타데이터 IP(http://169.254.169.254/*) 차단이 없습니다.'
        : insecureRemoteWs
          ? `scopes.websocket.urls에 비암호화 원격 ws:// 또는 와일드카드(${wsUrls.join(', ')})가 허용되었습니다.`
          : 'sql 권한이 활성화되었으나 scopes.sql.connections 허용 DB 목록이 비어 있거나 와일드카드(*)입니다.',
      recommendation:
        'http://169.254.169.254/*를 deny하고 WebSocket은 wss://만, SQL은 로컬 sqlite URI만 허용하세요.',
    });
  } else {
    findings.push({
      id: 'SEC-NET-05',
      category: 'Network · SQL',
      title: 'HTTP 클라우드 메타데이터 SSRF · WebSocket TLS(wss://) · SQL 연결 URI 스코프',
      status: 'pass',
      filePath: 'capabilities/default.json',
      detail: `169.254.169.254 SSRF 차단 · WSS(${wsUrls.length}개) · 허용 DB(${sqlConns.join(', ') || '없음'}) 격리 완료`,
      recommendation: '원격 DB 임의 접속, 평문 WebSocket 및 SSRF 우회가 차단되어 있습니다.',
    });
  }

  // 6. SEC-AST-06: assetProtocol scope containment
  const assetProto = appCfg?.app?.security?.assetProtocol;
  const assetScopes = assetProto?.scope ?? [];
  const wideAssetScope = assetScopes.some((s) => s === '*' || s === '**' || s === '/*');
  if (assetProto?.enable && (assetScopes.length === 0 || wideAssetScope)) {
    findings.push({
      id: 'SEC-AST-06',
      category: 'Capabilities',
      title: 'asset:// 커스텀 프로토콜 로컬 파일 노출 범위',
      status: 'fail',
      filePath: 'vein.conf.json',
      detail: 'assetProtocol.enable이 켜져 있으나 scope가 비어 있거나 전체 파일시스템(*)을 노출합니다.',
      recommendation: 'assetProtocol.scope를 /notes/*, /workspace/* 등 정적 미디어 경로로 제한하세요.',
    });
  } else {
    findings.push({
      id: 'SEC-AST-06',
      category: 'Capabilities',
      title: 'asset:// 커스텀 프로토콜 로컬 파일 노출 범위',
      status: 'pass',
      filePath: 'vein.conf.json',
      detail: assetProto?.enable
        ? `asset:// 접근 범위 제한됨 (${assetScopes.join(', ')})`
        : 'assetProtocol 비활성화됨',
      recommendation: '임의 로컬 파일 읽기가 차단되어 있습니다.',
    });
  }

  // 7. SEC-MOB-07: Mobile capability sandbox isolation
  const leakedDesktopPerms = (mobileCap?.permissions ?? []).filter((p) => DESKTOP_ONLY_PERMISSIONS.includes(p));
  if (!mobileCap) {
    findings.push({
      id: 'SEC-MOB-07',
      category: 'Mobile',
      title: 'iOS / Android 모바일 샌드박스 데스크톱 특권 분리',
      status: 'warn',
      filePath: 'capabilities/mobile.json',
      detail: 'capabilities/mobile.json이 없어 모바일 타깃이 데스크톱 권한으로 폴백될 수 있습니다.',
      recommendation: 'iOS/Android 전용 최소 권한 매니페스트(capabilities/mobile.json)를 유지하세요.',
    });
  } else if (leakedDesktopPerms.length > 0) {
    findings.push({
      id: 'SEC-MOB-07',
      category: 'Mobile',
      title: 'iOS / Android 모바일 샌드박스 데스크톱 특권 분리',
      status: 'fail',
      filePath: 'capabilities/mobile.json',
      detail: `모바일 프로필에 데스크톱 전용 특권(${leakedDesktopPerms.join(', ')})이 포함되어 있습니다.`,
      recommendation: '모바일 매니페스트에서 사이드카, 트레이, 전역 단축키, 자동 실행 권한을 제거하세요.',
    });
  } else {
    findings.push({
      id: 'SEC-MOB-07',
      category: 'Mobile',
      title: 'iOS / Android 모바일 샌드박스 데스크톱 특권 분리',
      status: 'pass',
      filePath: 'capabilities/mobile.json',
      detail: '사이드카 · 프로세스 재시작 · 자동 실행 · 트레이 · 전역 단축키 권한 0건 (완전 분리)',
      recommendation: 'App Store / Play Store 샌드박스 정책을 충족합니다.',
    });
  }

  // 8. SEC-FFI-08: Blood FFI package boundary & static effect checker
  const bloodToml = files['blood.toml'] ?? '';
  const coreHasFfi = /ffi\s*=\s*\[[^\]]*"packages\/vein-core"/.test(bloodToml);
  const abiOk =
    report.nativeAbiCoverage.totalSymbols > 0 &&
    report.nativeAbiCoverage.verifiedSymbols === report.nativeAbiCoverage.totalSymbols;

  if (coreHasFfi || report.errorCount > 0 || !abiOk) {
    findings.push({
      id: 'SEC-FFI-08',
      category: 'Blood FFI',
      title: 'Blood [permissions].ffi 코어 격리 및 C ABI 심볼 무결성',
      status: 'fail',
      filePath: 'blood.toml',
      detail: coreHasFfi
        ? '순수 코어 패키지(packages/vein-core)에 FFI 권한이 허용되어 메모리 안전 경계가 약화되었습니다.'
        : `정적 이펙트 오류 ${report.errorCount}건 · C ABI 검증 ${report.nativeAbiCoverage.verifiedSymbols}/${report.nativeAbiCoverage.totalSymbols}`,
      recommendation: 'vein-core를 순수 Blood로 유지하고 모든 extern service C 심볼을 3개 OS 브릿지와 일치시키세요.',
    });
  } else {
    findings.push({
      id: 'SEC-FFI-08',
      category: 'Blood FFI',
      title: 'Blood [permissions].ffi 코어 격리 및 C ABI 심볼 무결성',
      status: 'pass',
      filePath: 'blood.toml',
      detail: `vein-core 순수 Blood 격리 · 정적 오류 0건 · ${report.nativeAbiCoverage.verifiedSymbols}/${report.nativeAbiCoverage.totalSymbols} C ABI 일치`,
      recommendation: '컴파일 타임 대수적 이펙트 및 FFI 경계가 모두 검증되었습니다.',
    });
  }

  const passCount = findings.filter((f) => f.status === 'pass').length;
  const warnCount = findings.filter((f) => f.status === 'warn').length;
  const failCount = findings.filter((f) => f.status === 'fail').length;

  return {
    findings,
    passCount,
    warnCount,
    failCount,
    allClear: failCount === 0 && warnCount === 0,
  };
}

export function remediateSecurityConfig(files: Record<string, string>): Record<string, string> {
  const nextFiles = { ...files };

  // Harden vein.conf.json
  try {
    const conf = JSON.parse(nextFiles['vein.conf.json'] ?? '{}') as Record<string, unknown>;
    const app = { ...((conf.app as Record<string, unknown> | undefined) ?? {}) };
    const sec = { ...((app.security as Record<string, unknown> | undefined) ?? {}) };
    sec.csp =
      "default-src 'self' vein://localhost asset://localhost vein-media://localhost; script-src 'self'; style-src 'self' 'unsafe-inline'";
    sec.freezePrototype = true;
    sec.pattern = { use: 'isolation', options: { dir: '../dist-isolation' } };
    sec.assetProtocol = { enable: true, scope: ['/notes/*', '/workspace/*'] };
    app.security = sec;
    conf.app = app;
    nextFiles['vein.conf.json'] = JSON.stringify(conf, null, 2);
  } catch {
    // ignore malformed JSON
  }

  // Harden capabilities/default.json
  try {
    const cap = JSON.parse(nextFiles['capabilities/default.json'] ?? '{}') as CapabilityConfig;
    const conf = JSON.parse(nextFiles['vein.conf.json'] ?? '{}') as VeinAppConfig;
    const bundledBins = conf.bundle?.externalBin ?? ['binaries/vein-worker'];
    const cleanFsAllow = (cap.scopes?.fs?.allow ?? ['/notes/*', '/workspace/*', '/store/*']).filter(
      (r) => r !== '*' && r !== '**' && r !== '/*' && r !== '/**',
    );
    const fsDeny = Array.from(new Set([...(cap.scopes?.fs?.deny ?? []), '/etc/*', '/System/*', '/*/.env*']));
    const httpDeny = Array.from(new Set([...(cap.scopes?.http?.deny ?? []), 'http://169.254.169.254/*']));
    const sqlConns = (cap.scopes?.sql?.connections ?? ['sqlite:notes.db']).filter((c) => c !== '*');
    const cleanWsUrls = (
      cap.scopes?.websocket?.urls ?? ['wss://echo.vein.blood-lang.org/*', 'wss://api.github.com/*']
    ).filter((u) => u.startsWith('wss://') || u.startsWith('ws://localhost') || u.startsWith('ws://127.0.0.1'));

    const hardenedCap: CapabilityConfig = {
      ...cap,
      scopes: {
        ...cap.scopes,
        fs: {
          allow: cleanFsAllow.length > 0 ? cleanFsAllow : ['/notes/*', '/workspace/*', '/store/*', '/vault/*', '/logs/*'],
          deny: fsDeny,
        },
        http: {
          allow: cap.scopes?.http?.allow ?? ['https://releases.vein.blood-lang.org/*', 'https://api.github.com/*'],
          deny: httpDeny,
        },
        websocket: {
          urls: cleanWsUrls.length > 0 ? cleanWsUrls : ['wss://echo.vein.blood-lang.org/*'],
        },
        shell: {
          sidecars: bundledBins,
        },
        sql: {
          connections: sqlConns.length > 0 ? sqlConns : ['sqlite:notes.db'],
        },
      },
    };
    nextFiles['capabilities/default.json'] = JSON.stringify(hardenedCap, null, 2);
  } catch {
    // ignore malformed JSON
  }

  // Harden capabilities/mobile.json
  if (nextFiles['capabilities/mobile.json']) {
    try {
      const mCap = JSON.parse(nextFiles['capabilities/mobile.json']) as CapabilityConfig;
      mCap.permissions = (mCap.permissions ?? []).filter((p) => !DESKTOP_ONLY_PERMISSIONS.includes(p));
      nextFiles['capabilities/mobile.json'] = JSON.stringify(mCap, null, 2);
    } catch {
      // ignore malformed JSON
    }
  }

  return nextFiles;
}
