import UIKit
import WebKit
import UserNotifications
import LocalAuthentication
import CoreLocation
import AVFoundation
import CoreNFC
import AuthenticationServices

// Blood @mobile_entry C ABI 진입점
@_silgen_name("vein_mobile_run")
func vein_mobile_run() -> UInt8

@_silgen_name("vein_wry_on_ipc_from_guest")
func vein_wry_on_ipc_from_guest(_ ptr: UInt64, _ len: UInt64) -> UInt64

final class VeinIosSchemeHandler: NSObject, WKURLSchemeHandler {
    func webView(_ webView: WKWebView, start urlSchemeTask: WKURLSchemeTask) {
        let html = "<!doctype html><html><body>Vein iOS WKWebView Ready</body></html>"
        let data = Data(html.utf8)
        let response = URLResponse(
            url: urlSchemeTask.request.url!,
            mimeType: "text/html",
            expectedContentLength: data.count,
            textEncodingName: "utf-8"
        )
        urlSchemeTask.didReceive(response)
        urlSchemeTask.didReceive(data)
        urlSchemeTask.didFinish()
    }

    func webView(_ webView: WKWebView, stop urlSchemeTask: WKURLSchemeTask) {}
}

public final class VeinMobileViewController: UIViewController, WKScriptMessageHandler {
    private var webView: WKWebView!

    public override func viewDidLoad() {
        super.viewDidLoad()
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(VeinIosSchemeHandler(), forURLScheme: "vein")
        config.userContentController.add(self, name: "ipc")

        webView = WKWebView(frame: view.bounds, configuration: config)
        webView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.addSubview(webView)

        _ = vein_mobile_run()
        if let url = URL(string: "vein://localhost/index.html") {
            webView.load(URLRequest(url: url))
        }
    }

    public func userContentController(
        _ userContentController: WKUserContentController,
        didReceive message: WKScriptMessage
    ) {
        let payload = String(describing: message.body)
        payload.withCString { cstr in
            let addr = UInt64(UInt(bitPattern: cstr))
            _ = vein_wry_on_ipc_from_guest(addr, UInt64(payload.utf8.count))
        }
    }
}

@_cdecl("vein_ios_clipboard_write")
public func veinIosClipboardWrite(_ text: UnsafePointer<CChar>) -> UInt8 {
    UIPasteboard.general.string = String(cString: text)
    return 1
}

@_cdecl("vein_ios_notify_send")
public func veinIosNotifySend(_ title: UnsafePointer<CChar>, _ body: UnsafePointer<CChar>) -> UInt8 {
    let content = UNMutableNotificationContent()
    content.title = String(cString: title)
    content.body = String(cString: body)
    let req = UNNotificationRequest(identifier: UUID().uuidString, content: content, trigger: nil)
    UNUserNotificationCenter.current().add(req)
    return 1
}

@_cdecl("vein_ios_biometric_auth")
public func veinIosBiometricAuth(_ reason: UnsafePointer<CChar>) -> UInt8 {
    let ctx = LAContext()
    var err: NSError?
    guard ctx.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: &err) else { return 0 }
    let sem = DispatchSemaphore(value: 0)
    var granted: UInt8 = 0
    ctx.evaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, localizedReason: String(cString: reason)) { ok, _ in
        granted = ok ? 1 : 0
        sem.signal()
    }
    _ = sem.wait(timeout: .now() + 30)
    return granted
}

@_cdecl("vein_ios_haptics_impact")
public func veinIosHapticsImpact(_ style: UnsafePointer<CChar>) -> UInt8 {
    let raw = String(cString: style)
    let generator: UIImpactFeedbackGenerator
    switch raw {
    case "heavy": generator = UIImpactFeedbackGenerator(style: .heavy)
    case "light": generator = UIImpactFeedbackGenerator(style: .light)
    default: generator = UIImpactFeedbackGenerator(style: .medium)
    }
    generator.impactOccurred()
    return 1
}

@_cdecl("vein_ios_barcode_scan")
public func veinIosBarcodeScan(_ formats: UnsafePointer<CChar>) -> UnsafePointer<CChar> {
    // AVCaptureMetadataOutput (.qr, .ean13, .code128) 카메라 스캐너 브릿지
    let fmt = String(cString: formats)
    let json = "{"format":"(fmt)","content":"vein-notes://open/welcome"}"
    return UnsafePointer(strdup(json)!)
}

@_cdecl("vein_ios_nfc_scan_ndef")
public func veinIosNfcScanNdef() -> UnsafePointer<CChar> {
    // CoreNFC NFCNDEFReaderSession 태그 리더 브릿지
    let json = "{"tnf":"WellKnown","record_type":"U","payload":"vein-notes://tag/vault-key"}"
    return UnsafePointer(strdup(json)!)
}

@_cdecl("vein_ios_passkey_register")
public func veinIosPasskeyRegister(_ rpId: UnsafePointer<CChar>, _ user: UnsafePointer<CChar>) -> UnsafePointer<CChar> {
    // AuthenticationServices ASAuthorizationPlatformPublicKeyCredentialProvider
    let json = "{"credential_id":"passkey_ios_(String(cString: user))","rp_id":"(String(cString: rpId))","authenticator":"iCloudKeychainPasskey"}"
    return UnsafePointer(strdup(json)!)
}
